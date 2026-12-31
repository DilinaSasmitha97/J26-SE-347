"""Mix the supplied takes with the original V7 score. Use only the V8 workspace."""
import json, re, sys, zipfile, subprocess
from pathlib import Path
import numpy as np
import imageio_ffmpeg

root=Path(__file__).resolve().parent
out=Path.home()/'Videos'/'TrustQL-V8'
work=out/'work'
work.mkdir(parents=True,exist_ok=True)
rate=48000
def ff(*args,data=None):
    return subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-hide_banner','-loglevel','error',
        '-xerror','-y',*args],input=data,stdout=subprocess.PIPE,check=True).stdout

# Each edit starts at an actual pause in the source. Speech plays at 1x.
edits=[
 ('How do we ma',[(0,7.33,3.35),(7.33,9.68,11.38)]),
 ('Our natural',[(0,6.24,16.5)]),
 ('To improve a',[(0,12.88,24.22)]),
 ('Every reques',[(0,8.82,39),(8.82,14.64,49.17)]),
 ('Multiple org',[(0,16.08,58.45)]),
 ('The system a',[(0,7.68,78.1)]),
 ('Beyond explo',[(0,6.53,89.65),(6.53,12.48,98.69)]),
 ('Our research',[(0,10.48,107.55)])]

def mix():
    source=Path.home()/'Downloads'/'ElevenLabs_Creative_Agent_Generations.zip'
    voice=np.zeros(rate*120,dtype='<f4')
    last=0
    with zipfile.ZipFile(source) as z:
        for prefix,sections in edits:
            name,=[f for f in z.namelist() if prefix in f and f.endswith('.mp3')]
            x=np.frombuffer(ff('-i','pipe:0','-ac','1','-ar',str(rate),'-f','f32le','pipe:1',data=z.read(name)),dtype='<f4')
            # Decoding a streamed MP3 can retain one trailing frame of padding.
            assert abs(len(x)/rate-sections[-1][1])<.04, name
            gain=.115/np.sqrt(np.mean(x*x))
            for start,end,dest in sections:
                stop=None if end==sections[-1][1] else round(rate*end)
                sample=x[round(rate*start):stop]*gain
                ramp=np.linspace(0,1,96)
                sample[:96]*=ramp
                sample[-96:]*=ramp[::-1]
                first=round(rate*dest)
                assert first>=last
                last=first+len(sample)
                voice[first:last]=sample
    score=root/'music-120s-41f93c8e463f.wav'
    if not score.exists():score=out.parent/'AlphaVoice'/'Original'/score.name
    graph=('[1:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];'
           '[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=1,afade=t=out:st=114:d=6,volume=3dB[m];'
           '[0:a]pan=stereo|c0=c0|c1=c0[n];[n][m]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]')
    ff('-f','f32le','-ar',str(rate),'-ac','1','-i','pipe:0','-i',score,'-filter_complex',graph,
       '-map','[mix]','-t','120','-c:a','aac','-b:a','256k',work/'mix.m4a',data=voice.tobytes())

def captions():
    lines=json.loads((root/'v7-captions.json').read_text(encoding='utf-8-sig'))
    # Cue changes on phrase boundaries, measured against the eight new clips.
    bounds=[
      ([3.35,5.45,7.38,10.55],[6,12]),([11.68,13.87],[]),
      ([16.5,19.4,22.8],[7]),([24.22,28.65,31.25],[9]),
      ([31.25,32.85,37.14],[2]),([39,41.98,43.76],[8]),
      ([43.76,47.78],[]),([49.4,52.46,55.14],[6]),
      ([58.45,61.94,64.63],[8]),([65.01,68.27,70.82],[6]),
      ([70.82,74.65],[]),([78.1,81.4],[]),([81.43,85.85],[]),
      ([89.65,91.8,96.1],[4]),([98.92,101.66,104.8],[6]),
      ([107.55,110.55,112.25],[7]),([112.32,115.05,118.18],[5])]
    def clock(t):
        m=round(t*1000)
        return f'00:{m//60000:02}:{m//1000%60:02},{m%1000:03}'
    subs=[]
    for (_,_,line),(times,cuts) in zip(lines,bounds,strict=True):
        words=line.split()
        for a,b,i,j in zip(times,times[1:], [0]+cuts,cuts+[len(words)]):
            c=' '.join(words[i:j])
            if len(c)>41:
                p=c.split()
                k=min(range(1,len(p)),key=lambda n:abs(len(' '.join(p[:n]))-len(c)/2))
                c=' '.join(p[:k])+'\n'+' '.join(p[k:])
            subs.append(f'{len(subs)+1}\n{clock(a)} --> {clock(b)}\n{c}')
    srt='\n\n'.join(subs)+'\n'
    (out/'TrustQL.srt').write_text(srt,encoding='utf8')
    vtt='WEBVTT\n\n'+re.sub(r'(\d\d:\d\d:\d\d),(\d{3})',r'\1.\2',srt)
    html=(root/'Play-ExhibitV7.html').read_text(encoding='utf8').replace('ExhibitV7','TrustQL')
    html=html.split('new Blob([')[0]+'new Blob(['+json.dumps(vtt)+'],{type:'+html.split('],{type:')[-1]
    (out/'Play-TrustQL.html').write_text(html,encoding='utf8')

def finish():
    target=out/'TrustQL.mp4'
    ff('-i',work/'picture.mp4','-i',work/'mix.m4a','-map','0:v','-map','1:a',
       '-vf','scale=in_range=auto:out_range=tv:out_color_matrix=bt709,format=yuv420p',
       '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
       '-c:v','libx264','-profile:v','main','-level:v','4.0','-g','48','-crf','15',
       '-preset','veryfast','-c:a','copy','-movflags','+faststart',target)
    ff('-i',target,'-vf','fps=1/5,scale=416:234,tile=4x6','-frames:v','1',work/'final.png')

if __name__=='__main__':
    if 'audio' in sys.argv:mix()
    captions()
    if 'finish' in sys.argv:finish()
