#!/bin/bash
# Phase 4 post-processing for one clip: normalise (silent, 1280x720, 24 fps), loop-fix idles, webm, poster.
# Usage: process.sh <name>   (reads raw/<name>.mp4, writes clips/<name>.mp4/.webm)
set -e
cd "$(dirname "$0")"
n=$1
ffmpeg -loglevel error -y -i raw/$n.mp4 -an -vf "scale=1280:720:flags=lanczos,fps=24,format=yuv420p" \
  -c:v libx264 -crf 18 -preset slow -movflags +faststart clips/$n.mp4
ssim() { ffmpeg -i "$1" -i "$2" -lavfi ssim -f null - 2>&1 | grep -o "All:[0-9.]*" | cut -d: -f2; }
first() { ffmpeg -loglevel error -y -i "$1" -vf "select=eq(n\,0)" -frames:v 1 "$2"; }
last()  { ffmpeg -loglevel error -y -sseof -0.05 -i "$1" -frames:v 1 -update 1 "$2"; }
T=/tmp/cm_$$; mkdir -p $T
if [[ $n == *_idle ]]; then
  first clips/$n.mp4 $T/f.png; last clips/$n.mp4 $T/l.png
  s=$(ssim $T/f.png $T/l.png); echo "$n loop SSIM before fix: $s"
  if (( $(echo "$s < 0.90" | bc -l) )); then
    D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 clips/$n.mp4); X=0.6
    ffmpeg -loglevel error -y -i clips/$n.mp4 -filter_complex \
     "[0]split[a][b];[a]trim=start=$X,setpts=PTS-STARTPTS[main];[b]trim=0:$X,setpts=PTS-STARTPTS[head];\
[main][head]xfade=transition=fade:duration=$X:offset=$(echo "$D-2*$X" | bc)[v]" \
     -map "[v]" -an -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart $T/loop.mp4
    mv $T/loop.mp4 clips/$n.mp4
    first clips/$n.mp4 $T/f.png; last clips/$n.mp4 $T/l.png
    echo "$n loop SSIM after crossfade: $(ssim $T/f.png $T/l.png)"
  fi
  ffmpeg -loglevel error -y -i clips/$n.mp4 -frames:v 1 -q:v 2 posters/$n.jpg
fi
ffmpeg -loglevel error -y -i clips/$n.mp4 -c:v libvpx-vp9 -crf 30 -b:v 0 -row-mt 1 -an clips/$n.webm
rm -rf $T
ls -la clips/$n.* | awk '{print $5, $9}'
