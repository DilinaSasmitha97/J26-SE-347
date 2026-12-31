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
    vtt="WEBVTT\n\n"+re.sub(r'(\d\d:\d\d:\d\d),(\d{3})',r'\1.\2',Path('ExhibitV5.srt').read_text(encoding='utf8'))
    html="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ExhibitV5 · TENSYMP 2027</title><style>body{margin:0;background:#0d211e}video{width:100vw;height:100dvh;display:block}video::cue{font: 1.8vw 'Segoe UI',sans-serif;color:white;background:#000d}</style><video controls playsinline autoplay src="ExhibitV5.mp4"><track kind="captions" srclang="en" label="English"></video><script>const captions=document.querySelector('track');captions.src=URL.createObjectURL(new Blob(["""+json.dumps(vtt)+"""],{type:'text/vtt'}))</script></html>"""
    Path('Play-ExhibitV5.html').write_text(html,encoding='utf8')
def audio():
    lines=read('v5-lines.json')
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
    Path('ExhibitV5.srt').write_text('\n\n'.join(subs),encoding='utf8')
    player()
    paths=read('v5-map.json')
    take=read('take.json')
    rate=48000
    audio=np.zeros(rate*120)
    rng=np.random.default_rng(4)
    def tap(t,amp,hz):
        i=int(t*rate)
        x=np.arange(1900)/rate
        sig=np.convolve(rng.normal(0,1,x.shape),np.ones(8)/8,'same')*.68+.2*np.sin(hz*6.28*x)+.26*np.sin(hz*1.7*x)
        audio[i:i+len(x)]+=amp*sig*(1-np.exp(-4500*x))*np.exp(-164*x)
    def when(s):
        for (a,p),(b,q) in zip(paths,paths[1:]):
            if p<=s<q and b-a>.05:
                t=a+(b-a)*(s-p)/(q-p)
                if not (16.65<t<26.7 or 42<t<51.42 or 57<t<66.38 or 95.48<t<104.88 or t>113.25):yield t
    for s,*_ in take['cursor']:
        for t in when(s):
            tap(t,.085,1280);tap(t+.074,.044,1950)
    for (s,_),(v,_) in zip(take['shots'],take['shots'][1:]):
        if .13<v-s<.21:
            for t in when(v):
                if rng.random()>.19:tap(t+rng.uniform(-.025,.024),rng.uniform(.012,.034),rng.uniform(530,1080))
    with wave.open('v5-clicks.wav','wb') as w:
        w.setparams((1,2,rate,0,'NONE',''))
        w.writeframes((audio*32767).astype('<i2').tobytes())
    ff('-i','music-120s-9f18903dc3a1.wav','-i','music-120s-41f93c8e463f.wav','-i','v5-clicks.wav','-i','music-120s-f942142210e8.wav','-filter_complex',
    '[0:a]asplit=2[body][forecast];[body]atrim=end=104.8[main];[forecast]atrim=start=104.8:end=110.46,asetpts=PTS-STARTPTS,afade=t=out:st=5.58:d=0.07,atempo=0.858,apad,atrim=duration=7.75[close];[main][close]concat=n=2:v=0:a=1[first];[3:a]atrim=start=3.72:end=11.15,asetpts=PTS-STARTPTS,afade=t=in:d=0.08,afade=t=out:st=7.27:d=0.14[last];[first][last]concat=n=2:v=0:a=1,highpass=f=75,acompressor=threshold=0.09:ratio=2:attack=10:release=130,volume=9dB[vox];[1:a]asplit=2[d][e];[d]atrim=end=62[f];[e]atrim=start=1:end=63,asetpts=PTS-STARTPTS[g];[f][g]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=0.6,afade=t=out:st=116.5:d=3.5,volume=1dB[bed];[vox][bed][2:a]amix=inputs=3:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]','-map','[mix]','-t','120','-ac','2','-ar','48000','-c:a','aac','-b:a','256k','v5.m4a')
    Path('v5-clicks.wav').unlink()
if __name__=='__main__':
    if 'audio' in sys.argv:audio()
    else:
        ff('-i','v5-silent.mp4','-i','v5.m4a','-map','0:v','-map','1:a','-vf','scale=in_range=auto:out_range=tv:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-profile:v','main','-level:v','4.0','-g','48','-crf','15','-preset','veryfast','-c:a','copy','-movflags','+faststart','ExhibitV5.mp4')
        ff('-i','ExhibitV5.mp4','-vf','fps=1/5,scale=416:234,tile=4x6','-frames:v','1','-q:v','2','ExhibitV5.jpg')

