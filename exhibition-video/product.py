import subprocess as sp,sys,json,wave
from pathlib import Path
import imageio_ffmpeg,numpy as np
def ff(*args):
    sp.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-xerror','-y',*args],check=True)
if 'sound' in sys.argv:
    data=json.loads(Path('take.json').read_text())
    rng=np.random.default_rng(347)
    rate=48000
    audio=np.zeros(120*rate)
    def tap(start,amp,freq):
        i=int(start*rate)
        t=np.arange(2400)/rate
        noise=rng.normal(0,1,t.shape)
        sig=np.convolve(noise,np.ones(7)/7,'same')*.66+np.sin(6.283*freq*t)*.19+np.sin(6.283*freq*.27*t)*.3
        audio[i:i+len(t)]+=amp*sig*np.exp(-t*165)*(1-np.exp(-t*4000))
    for t,*_ in data['cursor']:
        tap(t,.13,1320);tap(t+.078,.08,1860)
    for (s,_),(t,_) in zip(data['shots'],data['shots'][1:]):
        if .13<t-s<.21:
            tap(t+rng.uniform(-.035,.025),rng.uniform(.018,.042),rng.uniform(760,1190))
            if rng.random()<.46:tap(t+rng.uniform(.06,.115),.02,rng.uniform(520,900))
    with wave.open('touch.wav','wb') as w:
        w.setparams((1,2,rate,0,'NONE',''))
        w.writeframes((audio*32767).astype('<i2').tobytes())
    ff('-i','music-120s-41f93c8e463f.wav','-i','touch.wav','-filter_complex','[0:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=0.45,afade=t=out:st=116:d=4,volume=11dB[m];[m][1:a]amix=inputs=2:normalize=0,alimiter=limit=0.87:level=false:latency=true[mix]','-map','[mix]','-t','120','-c:a','aac','-b:a','256k','product.m4a')
    Path('touch.wav').unlink()
else:
    ff('-i','footage.mp4','-i','product.m4a','-map','0:v','-map','1:a','-vf',"select='not(eq(n,820))',fps=24,scale=in_range=auto:out_range=tv:out_color_matrix=bt709,format=yuv420p",'-colorspace','bt709','-color_range','tv','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-profile:v','main','-level:v','4.0','-crf','15','-preset','veryfast','-g','48','-c:a','copy','-movflags','+faststart','Product.mp4')
    ff('-i','Product.mp4','-vf','fps=1/5,scale=416:234,tile=4x6','-frames:v','1','-q:v','2','Product.jpg')


