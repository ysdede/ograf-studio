# Video and stills in this kit

This file tells you how to place a preview background, a local clip and a still under a graphic layer.

**Done when:** every pane carries its own still or clip, and the transparent-overlay master stays separate.

## Preview background versus a graphic layer

- [ ] 1. Click empty canvas to show Composition Settings.
- [ ] 2. Under Canvas Layout, Presentation background offers None, Big Buck Bunny looping video, Still image and Webcam.
      - These options are editor-only. They are not exported.
      - No arbitrary local video picker exists for this preview background.
- [ ] 3. For your own local clip, use a Media Cue that targets a full-canvas rectangle behind the overlays.
      - That makes the video part of the graphic, and it is real-time only.
- [ ] 4. Keep Transparent output on for external-composite overlays.

## Fill a split pane with a local clip

- [ ] 1. Open a standalone split `.ogs`.
      - An example is `outputs/two-person/Civic-Live101-two-person.ogs`.
      - That path is absent in this workspace.
- [ ] 2. In Resources, expand Media and click + Video.
      - Choose `R:\footage\26451-358778852.mp4`, or another MP4 or WebM file.
      - That path is absent in this workspace.
- [ ] 3. Select the HOLD keyframe, frame 24.
      - Then use the clip card's Create Cue at Keyframe.
- [ ] 4. Expand Playback Cue.
      - In Video target, choose Paint layer.
      - Then choose the intended window rectangle, for example `two-person-window-outline-0`.
      - Use one cue per window.
      - Do not target `two-person-frame`. That layer is the entire navy frame with cutouts.
- [ ] 5. Choose Cover to fill, Contain to preserve the whole image with space, or Stretch to distort it.
      - Set Loop and Mute as you choose.
      - Use X/Y positioning to keep the subject inside portrait panes.
- [ ] 6. Create another cue for `two-person-window-outline-1` and choose its source independently.
      - A third pane needs a third cue.
- [ ] 7. Play the timeline to see video.
      - Video playback is real-time.
      - The combined showcase (an MP4) uses external FFmpeg compositing.
      - It does not use media cues secretly embedded in your `.ogs`.
- [ ] 8. For a video-containing export, enable Real-time and disable Non-real-time.
      - Certify or save the changed project before export.
      - Preserve the original transparent-overlay master separately.
- [ ] 9. If you want a dedicated paint target instead, add one rectangle per window at its measured bounds.
      - Put that rectangle behind the frame and border layers.
      - Then target that rectangle with its Media Cue.
      - For the standalone two-person master, pane0 bounds are `x141,y228,width801,height594`.
      - The pane1 bounds are `x978,y228,width801,height594`.
      - These numbers differ from the overview board's scaled placement.

## Stills

- [ ] 1. Use the Image tool or Choose files, or Resources → Images → Add to canvas.
- [ ] 2. Add a separate image per window.
      - Position and resize the image to the measured window bounds.
      - Keep the frame and borders above it.
- [ ] 3. Stills embed and export without the real-time video restriction.

## Additional cat clips located

- [ ] 1. These source-page links name the located cat clips.
      - Close up of Kitten Playing: https://www.pexels.com/video/close-up-of-kitten-playing-13925467/
      - Playful Kitten Exploring Indoors: https://www.pexels.com/video/playful-kitten-exploring-indoors-35168660/
      - Playful Cats Interacting at Night: https://www.pexels.com/video/playing-cats-kitten-night-life-10295142/
- [ ] 2. No remote clip was downloaded for this test.
- [ ] 3. The combined showcase uses your supplied local clip with time offsets 0, 4 and 8 seconds and subject-focused cropping.

## Combined showcase

- [ ] 1. The combined showcase is `showcase-cat/civic-live-all-assets-cat-showcase.mp4`.
      - It runs 44 seconds at 1920x1080 and 25fps.
      - That path is absent in this workspace.
- [ ] 2. The showcase has a persistent channel/location/time bug and a LIVE badge.
- [ ] 3. The showcase has sequential scenes.
      - 1-6s: anchor ID/location.
      - 7-12s: economist ID/quote.
      - 13-18s: researcher ID/sidebar.
      - 19-24s: two-person/discussion.
      - 25-30s: three-person.
      - 31-36s: alternate two-person.
      - 37-42s: anchor/remote.
- [ ] 4. Native module transforms reposition whole assets for this demo.
      - The internal authored geometry is unchanged.
- [ ] 5. The test checked all 13 asset placement rectangles for simultaneous intersection.
- [ ] 6. Speaker video fills are an external demo composition.
      - The original `.ogs` files remain editable transparent overlays.
