"""Remix the original score and eight dry narration clips without encoding video."""
from pathlib import Path
import subprocess as sp
import sys
import imageio_ffmpeg
import numpy as np

root = Path(__file__).resolve().parent
folder = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Videos'/'AlphaVoice'
folder.mkdir(parents=True, exist_ok=True)
ff = imageio_ffmpeg.get_ffmpeg_exe()
source = root/'ExhibitV7.mp4'
score = root/'music-120s-41f93c8e463f.wav'
slots = [(3,15.4),(16.4,23.9),(24.4,37.3),(38.55,56.1),
         (57.6,75.2),(77.5,87.2),(88,104.7),(106.55,118.95)]
rate = 48000
track = np.zeros(rate*120,dtype='<f4')
for i,(start,end) in enumerate(slots,1):
    files = [p for p in folder.glob(f'{i:02}.*') if p.suffix.lower() in {'.wav','.mp3','.flac','.m4a'}]
    if len(files)!=1:
        sys.exit(f'Provide one recording named {i:02}.wav or {i:02}.mp3 in {folder}')
    raw = sp.check_output([ff,'-v','error','-i',str(files[0]),'-ac','1','-ar',str(rate),'-f','f32le','-'])
    x = np.frombuffer(raw,dtype='<f4')
    active = np.flatnonzero(abs(x)>max(.0001,abs(x).max()*.003))
    if not len(active):sys.exit(f'Silent clip {i}')
    x = x[max(0,active[0]-2400):active[-1]+4800]
    factor = len(x)/rate/(end-start)
    print(f'{i:02} recorded {len(x)/rate:.1f}s, target {end-start:.1f}s')
    if not .88 <= factor <= 1.12:
        sys.exit(f'Record clip {i:02} again a little '+('faster' if factor>1 else 'slower'))
    # Preserve pitch. Match the average voice level of the original cut.
    args = [ff,'-v','error','-f','f32le','-ar',str(rate),'-ac','1','-i','-',
            '-af',f'atempo={factor}','-f','f32le','-']
    y = np.frombuffer(sp.check_output(args,input=x.tobytes()),dtype='<f4')
    pos = round(rate*start)
    track[pos:pos+len(y)] = y * (.12 / max(np.sqrt(np.mean(y*y)),.00001))

out = folder/'ExhibitV7-ElevenLabs.mp4'
mix = ('[2:a]asplit=2[a][b];[a]atrim=end=62[c];[b]atrim=start=1:end=63,asetpts=PTS-STARTPTS[d];'
       '[c][d]acrossfade=d=4:c1=qsin:c2=qsin,afade=t=in:d=1,afade=t=out:st=114:d=6,volume=3dB[m];'
       '[1:a]pan=stereo|c0=c0|c1=c0[n];[n][m]amix=inputs=2:normalize=0,alimiter=limit=0.88:level=false:latency=true[mix]')
sp.run([ff,'-v','error','-n','-i',str(source),'-f','f32le','-ar',str(rate),'-ac','1','-i','-',
        '-i',str(score),'-filter_complex',mix,'-map','0:v:0','-map','[mix]','-c:v','copy',
        '-c:a','aac','-b:a','256k','-movflags','+faststart',str(out)],input=track.tobytes(),check=True)
def video_hash(path):
    return sp.check_output([ff,'-v','error','-i',str(path),'-map','0:v:0','-c:v','copy','-f','hash','-'])
if video_hash(source)!=video_hash(out):sys.exit('Video stream mismatch. Keep the original.')
print('Identical video stream verified.',out)
