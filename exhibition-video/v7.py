import tempfile
from pathlib import Path
import numpy as np, imageio_ffmpeg as io, subprocess as sp, json, sys, wave
def ff(*args):
    sp.run([io.get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-y','-xerror',*args],check=True)
def read(s):return json.loads(Path(s).read_text(encoding='utf-8-sig'))
def tc(t):
    ms=round(t*1000)
    return f'00:{ms//60000:02}:{ms//1000%60:02},{ms%1000:03}'
def player():
    import re
    vtt="WEBVTT\n\n"+re.sub(r'(\d\d:\d\d:\d\d),(\d{3})',r'\1.\2',Path('ExhibitV7.srt').read_text(encoding='utf8'))
    html="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ExhibitV7 · TENSYMP 2027</title><style>body{margin:0;background:#0d211e}video{width:100vw;height:100dvh;display:block}video::cue{font: 1.8vw 'Segoe UI',sans-serif;color:white;background:#000d}</style><video controls playsinline autoplay src="ExhibitV7.mp4"><track kind="captions" srclang="en" label="English"></video><script>const captions=document.querySelector('track');captions.src=URL.createObjectURL(new Blob(["""+json.dumps(vtt)+"""],{type:'text/vtt'}))</script></html>"""
    Path('Play-ExhibitV7.html').write_text(html,encoding='utf8')
def audio():
    lines=read('v7-captions.json')
    subs=[]
    for a,b,text in lines:
        chunks=[]
        words=text.split()
        while len(' '.join(words))>78:
            cut=min(range(5,len(words)),key=lambda j:abs(len(' '.join(words[:j]))-len(' '.join(words))/2)-(10 if words[j-1][-1] in '.,?' else 0))
            chunks.append(' '.join(words[:cut]))
            words=words[cut:]
        chunks.append(' '.join(words))
        for i,c in enumerate(chunks):
            start=a+(b-a)*i/len(chunks)
            end=a+(b-a)*(i+1)/len(chunks)
            if len(c)>42:
                parts=c.split()
                j=min(range(1,len(parts)),key=lambda j:abs(len(' '.join(parts[:j]))-len(c)/2))
                c=' '.join(parts[:j])+'\n'+' '.join(parts[j:])
            subs.append(f'{len(subs)+1}\n{tc(start)} --> {tc(end)}\n{c}')
    Path('ExhibitV7.srt').write_text('\n\n'.join(subs),encoding='utf8')
    player()
    voice=Path('music-120s-91a228e58c95.wav')
    if not voice.exists():
        archive=voice.with_suffix('.flac')
        voice=Path(tempfile.gettempdir())/'ExhibitV7'/voice
        voice.parent.mkdir(exist_ok=True)
        if archive.exists():ff('-i',str(archive),str(voice))
    # Keep one reading of "adapts", cutting at the word boundary.
    with wave.open(str(voice),'rb') as source:
        params=source.getparams()
        original=np.frombuffer(source.readframes(params.nframes),dtype='<i2').reshape(-1,params.nchannels)
    data=original.copy()
    index=lambda t:round(params.framerate*t)
    data[index(76):index(82.2)]=0
    for start,end,shift in [(76.2,78.01,.96),(79.7,82.15,-.90)]:
        clip=original[index(start):index(end)].copy()
        clip[-480:]=(clip[-480:]*np.linspace(1,0,480)[:,None]).astype('<i2')
        pos=index(start+shift)
        data[pos:pos+len(clip)]=clip
    edited=Path(tempfile.gettempdir())/'v7-edited.wav'
    with wave.open(str(edited),'wb') as output:
        output.setparams(params)
        output.writeframes(data.tobytes())
    ff('-i',str(edited),'-i','music-120s-41f93c8e463f.wav','-filter_complex',
    '[1:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=1,afade=t=out:st=114:d=6,volume=3dB[m];[0:a]pan=stereo|c0=c0|c1=c0,volume=12dB[n];[n][m]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]','-map','[mix]','-t','120','-c:a','aac','-b:a','256k','v7.m4a')

if __name__=='__main__':
    if 'audio' in sys.argv:audio()
    else:
        ff('-i',str(Path(tempfile.gettempdir())/'v7-silent.mp4'),'-i','v7.m4a','-map','0:v','-map','1:a','-vf','scale=in_range=auto:out_range=tv:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-profile:v','main','-level:v','4.0','-g','48','-crf','15','-preset','veryfast','-c:a','copy','-movflags','+faststart','ExhibitV7.mp4')
        ff('-i','ExhibitV7.mp4','-vf','fps=1/5,scale=416:234,tile=4x6','-frames:v','1','-q:v','2','ExhibitV7.jpg')

