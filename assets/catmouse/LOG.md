# Cat & Mouse asset log

| Asset | Tool | Attempt | Result | Notes |
|---|---|---|---|---|
| refs/BG_PLATE | Gemini (Nano Banana) | 1 | ✅ kept | cushion+saucer centre third, mouse hole right, nothing cropped |
| refs/SHEET_CAT | Gemini | 1 | ✅ kept | 4 poses consistent, no text |
| refs/SHEET_MOUSE | Gemini | 1 | ✅ kept | 4 poses consistent, no text |
| keyframes/K_TOM_REST | Gemini edit of plate (conversational ref to sheet) | 1 | ✅ kept | SSIM vs plate 0.888 (character covers part of frame) |
| keyframes/K_JERRY_REST | Gemini edit of plate | 1 | ✅ kept | SSIM vs plate 0.945; 50/50 overlay with K_TOM_REST shows room, cushion, saucer and hole aligned |

Keyframe SSIM K_TOM_REST ↔ K_JERRY_REST: 0.885 (differences are the characters only).
Both keyframes normalised to 1280×720 PNG with the §3 ffmpeg command.

## Video clips (Veo via the Gemini app "Create video", start frame only)
Google Flow (frames-to-video with start + end frame) needs a first-use consent the user has not given, so every clip uses the
start frame only. Idle loops are checked by SSIM and crossfaded if needed; transition endings rely on the player's 150 ms crossfade.
Gemini clips are 10.0 s at 1280×720, 24 fps, with audio (stripped in processing). Gemini allowed about 2 videos generating at once;
extra requests failed with "unusually high traffic … at full capacity" and were retried.

| Clip | Start frame | Attempts | Result | Notes |
|---|---|---|---|---|
| tom_idle | K_TOM_REST | 1 | ✅ kept | camera locked, laps milk mid-clip, returns to pose; loop SSIM 0.967 → no crossfade needed |
| tom_takeover | K_JERRY_REST | 2 (1st: capacity error) | ✅ kept | all beats readable (sneak, cushion yank, mouse flees to hole, cat settles); camera locked; end pose differs slightly from K_TOM_REST |
