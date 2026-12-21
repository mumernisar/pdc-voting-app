#!/bin/bash
# Builds the clips Gemini could not deliver, from Veo clip D (tom_takeover_veo) without any new generation:
#  - tom_takeover : D + impact frame (white flash + 8-frame shake) at the cushion yank
#  - jerry_takeover: Veo clip C + impact frame + blend into jerry_idle (fallback: D reversed, "rewind" gag)
#  - jerry_idle   : D's first frame, 8 s seamless breathing zoom around the cushion
set -e
cd "$(dirname "$0")"
SRC=raw/tom_takeover_veo.mp4
BASE="scale=1280:720:flags=lanczos,fps=24,format=yuv420p"
# impact(a,b_flash,c_shake): flash on frames a..b, shake on frames a..c
impact() {
  local a=$1 b=$2 c=$3
  echo "split[base][s];[s]scale=1344:756,crop=1280:720:32+14*sin(n*2.3)*if(between(n\,$a\,$c)\,1\,0):18+10*cos(n*3.1)*if(between(n\,$a\,$c)\,1\,0)[shk];\
[base][shk]overlay=enable='between(n,$a,$c)',drawbox=c=white@0.75:t=fill:enable='eq(n,$a)',drawbox=c=white@0.4:t=fill:enable='between(n,$a+1,$b)'"
}
ffmpeg -loglevel error -y -i $SRC -an -filter_complex "[0]$BASE,$(impact 52 54 59)" -c:v libx264 -crf 16 -pix_fmt yuv420p raw/tom_takeover.mp4
# jerry_takeover: Veo clip C if present (impact frame when the milk hits the cat, cut at frame 204
# where the pose best matches jerry_idle, then 0.25 s blend into jerry_idle's first frame, which also
# fades out the spilled milk). Fallback: clip D reversed ("rewind" gag).
if [ -f raw/jerry_takeover_veo.mp4 ]; then
ffmpeg -loglevel error -y -i raw/jerry_idle_veo.mp4 -vf "$BASE,select=eq(n\,0)" -frames:v 1 /tmp/jerry_idle0.png
ffmpeg -loglevel error -y -i raw/jerry_takeover_veo.mp4 -loop 1 -t 1 -i /tmp/jerry_idle0.png -an -filter_complex \
 "[0]$BASE,trim=end_frame=204,setpts=PTS-STARTPTS,$(impact 46 48 53)[a];[1]$BASE,settb=AVTB[b];[a]settb=AVTB[a2];[a2][b]xfade=transition=fade:duration=0.25:offset=8.25,format=yuv420p" \
 -c:v libx264 -crf 16 -pix_fmt yuv420p raw/jerry_takeover.mp4
else
N=$(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 $SRC)
R=$((N-1-55))
ffmpeg -loglevel error -y -i $SRC -an -filter_complex "[0]$BASE,reverse,$(impact $R $((R+2)) $((R+7))),tpad=stop_mode=clone:stop_duration=0.5" -c:v libx264 -crf 16 -pix_fmt yuv420p raw/jerry_takeover.mp4
fi
# idle: only if no Veo jerry_idle exists (fallback). First frame of D, zoom 1.000..1.010 around the cushion (approx 33% x, 63% y), period 4 s, 8 s total
if [ ! -f raw/jerry_idle_veo.mp4 ]; then
ffmpeg -loglevel error -y -i $SRC -vf "$BASE,select=eq(n\,0)" -frames:v 1 /tmp/jerry_still.png
ffmpeg -loglevel error -y -loop 1 -i /tmp/jerry_still.png -filter_complex \
 "scale=2560:1440,zoompan=z='1+0.010*(1-cos(2*PI*on/96))/2':x='0.33*iw-0.33*iw/zoom':y='0.63*ih-0.63*ih/zoom':d=1:s=1280x720:fps=24,format=yuv420p" \
 -frames:v 192 -c:v libx264 -crf 16 raw/jerry_idle.mp4
else cp raw/jerry_idle_veo.mp4 raw/jerry_idle.mp4; fi
echo built
