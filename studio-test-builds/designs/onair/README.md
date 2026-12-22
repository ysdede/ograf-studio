# On-air benchmark designs

Nine graphics for comparing realtime shader drawing: seven at 1920 x 1080, one at 3840 x 2160 and one at 7680 x 4320.

| File | What it shows | Shader layers |
| --- | --- | --- |
| `news-desk` | Name strap and story box over a moving wall | 5 |
| `ticker-wall` | Five tickers at different speeds over a dimmed wall | 6 |
| `harbor-desk-4k` | 3840 x 2160 news desk: seven tickers in five scripts, a live window, two side panels, shader-filled headline | 15 |
| `harbor-desk-8k` | 7680 x 4320 version of the same desk: one shader picture, shader-filled headline and tab, and a light trail in the text of two crawls | 4, plus one per visible headline in two crawls |
| `hockey-night` | Score ribbon and official review over a wall | 12 |
| `match-card` | Full-screen match card | 6 |
| `weather-strip` | Three-day strip over a wall | 6 |
| `event-standby` | Full-screen standby | 2 |
| `news-desk-plain` | `news-desk` with solid fills, the control | 0 |

`build.py` joins finished design projects into these files; the source projects are not in this repository. Each Studio build then opened every file in its own editor, validated it, certified it for realtime and exported it. `harbor.py` adds library shaders to the Harbor Desk layout in the same way, and `harbor8k.py` makes the 8K version from its result. Studio draws each shader at 4096 pixels wide and 8.4 megapixels at most, so large shader areas are scaled up in the 8K graphic; type and edges are not. Fonts: Source Sans 3, Barlow Condensed, Roboto Condensed, Noto Sans Arabic and Noto Sans CJK subsets.
