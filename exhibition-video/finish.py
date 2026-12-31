from pathlib import Path
import subprocess as sp, json, sys, imageio_ffmpeg
ff=imageio_ffmpeg.get_ffmpeg_exe()
def run(*args):
    sp.run([ff,'-hide_banner','-loglevel','error','-y',*args],check=True)
def tc(t):
    return f'00:{int(t)//60:02}:{int(t)%60:02},{round((t-int(t))*1000):03}'
lines=json.loads(Path('lines.json').read_text(encoding='utf-8-sig'))
Path('Exhibit.srt').write_text('\n\n'.join(f'{i+1}\n{tc(a)} --> {tc(b)}\n{s}' for i,(a,b,s) in enumerate(lines)), encoding='utf8')
if 'mix' in sys.argv:
    run('-i','music-120s-63bc131283e0.wav','-i','music-120s-41f93c8e463f.wav','-filter_complex',
    '[1:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=1,afade=t=out:st=114:d=6,volume=3dB[m];[0:a]volume=15dB[n];[n][m]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]','-map','[mix]','-t','120','-c:a','aac','-b:a','256k','mix.m4a')
else:
    from focus import indicator
    run('-i','visual.mp4','-i','mix.m4a','-filter_complex',indicator(),'-map','[v4]','-map','1:a','-c:a','copy','-c:v','libx264','-preset','veryfast','-crf','15','-pix_fmt','yuv420p','-t','120','-movflags','+faststart','Exhibit.mp4')
    run('-i','Exhibit.mp4','-vf','fps=1/5,scale=480:270,tile=4x6','-frames:v','1','-q:v','2','review.jpg')

