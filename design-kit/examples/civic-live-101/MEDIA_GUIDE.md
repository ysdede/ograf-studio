# Video and stills in this kit

## Preview background versus a graphic layer

Click empty canvas to show Composition Settings. Under Canvas Layout, Presentation background offers None, Big Buck Bunny looping video, Still image and Webcam. These are editor-only and not exported. There is currently no arbitrary local video picker for this preview background.

For your own local clip, use a Media Cue targeting a full-canvas rectangle behind the overlays. That makes the video part of the graphic and is real-time only. Keep Transparent output on for external-composite overlays.

## Fill a split pane with a local clip

1. Open a standalone split .ogs, for example outputs/two-person/Civic-Live101-two-person.ogs.
2. In Resources, expand Media and click + Video. Choose R:\footage\26451-358778852.mp4 (or another MP4/WebM).
3. Select the HOLD keyframe/frame24, then use the clip card's Create Cue at Keyframe.
4. Expand Playback Cue. In Video target choose Paint layer, then the intended window rectangle, for example two-person-window-outline-0. Use one cue per window. Do not target two-person-frame, which is the entire navy frame with cutouts.
5. Choose Cover to fill, Contain to preserve the whole image with space, or Stretch to distort it. Set Loop and Mute as desired. Use X/Y positioning to keep the subject inside portrait panes.
6. Create another cue for two-person-window-outline-1 and choose its source independently. A third pane needs a third cue.
7. Play the timeline to see video. Video playback is real-time; the MP4 showcase below uses external FFmpeg compositing, not media cues secretly embedded in your .ogs.
8. For a video-containing export, enable Real-time and disable Non-real-time; certify/save the changed project before export. Preserve the original transparent-overlay master separately.

If you want a dedicated paint target instead, add one rectangle per window at its measured bounds, put it behind the frame and border layers, then target that rectangle with its Media Cue. For the standalone two-person master, pane0 bounds are x141,y228,width801,height594 and pane1 bounds x978,y228,width801,height594. These numbers differ from the overview board's scaled placement.

## Stills

Use the Image tool/Choose files or Resources -> Images -> Add to canvas. Add a separate image per window; position/resize to the measured window bounds, with the frame/borders above it. Stills embed/export without the real-time video restriction.

## Additional cat clips located

- Close up of Kitten Playing: https://www.pexels.com/video/close-up-of-kitten-playing-13925467/
- Playful Kitten Exploring Indoors: https://www.pexels.com/video/playful-kitten-exploring-indoors-35168660/
- Playful Cats Interacting at Night: https://www.pexels.com/video/playing-cats-kitten-night-life-10295142/

These are source-page links; no remote clips downloaded for this test. The actual showcase uses your supplied local clip with time offsets0/4/8seconds and subject-focused cropping.

## Combined showcase

showcase-cat/civic-live-all-assets-cat-showcase.mp4:44seconds,1920x1080,25fps. Persistent channel/location/time bug andLIVEbadge. Sequential scenes:1-6s anchorID/location,7-12s economistID/quote,13-18s researcherID/sidebar,19-24s two-person/discussion,25-30s three-person,31-36s alternate two-person,37-42s anchor/remote. Native module transforms reposition whole assets for this demo; internal authored geometry is unchanged. All13 asset placement rectangles were checked for simultaneous intersection. Speaker video fills are external demo composition; original .ogs files remain editable transparent overlays.
