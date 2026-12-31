from pathlib import Path
import subprocess as sp, json, sys, imageio_ffmpeg
ff=imageio_ffmpeg.get_ffmpeg_exe()
def run(*args):
    sp.run([ff,'-hide_banner','-loglevel','error','-y',*args],check=True)
def tc(t):
    return f'00:{int(t)//60:02}:{int(t)%60:02},{round((t-int(t))*1000):03}'
lines=json.loads(Path('research.json').read_text(encoding='utf-8-sig'))
Path('Research.srt').write_text('\n\n'.join(f'{i+1}\n{tc(a)} --> {tc(b)}\n{s}' for i,(a,b,s) in enumerate(lines)), encoding='utf8')
if 'mix' in sys.argv:
    run('-i','music-120s-06b18880fb55.wav','-i','music-120s-41f93c8e463f.wav','-filter_complex',
    '[1:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=1,afade=t=out:st=114:d=6,volume=0dB[m];[0:a]volume=15dB[n];[n][m]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]','-map','[mix]','-t','120','-c:a','aac','-b:a','256k','research-mix.m4a')
else:
    run('-i','research-video.mp4','-i','research-mix.m4a','-map','0:v','-map','1:a','-c','copy','-t','120','-movflags','+faststart','Research.mp4')
    run('-i','Research.mp4','-vf','fps=1/6,scale=480:270,tile=4x5','-frames:v','1','-q:v','2','research-review.jpg')
