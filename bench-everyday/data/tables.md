
#### Mode A: default flags (display-locked rAF, 32 Hz Remote Desktop adapter)


**Variant A (no shaders)**, mean of 3 rounds (min-max in brackets for fps, main-thread busy, GPU 3D):

| Design | Build | rAF fps | Frame mean / p95 / p99 ms | >16.7 ms % | >33 ms (n/run) | Main-thread busy % | GPU-proc CPU % | GPU 3D % (this process) | GPU mem MiB (this process) | nvidia-smi util delta | Draws/rAF | WebGL ctx | Copies/rAF | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D1 lower third + ticker | 7deec70 (baseline) | 31.7 (31.7-31.8) | 31.38 / 32 / 32.2 | 100 | 2/2/0 | 7.6 (6.6-8.7) | 10.6 | 4.6 (4.3-5.2) | 128 | 3.3 | 0 | 0 | 0 | 4.3 |
| D1 lower third + ticker | PR #11 (b384ff1) | 31.7 (31.6-31.8) | 31.42 / 32 / 32.2 | 100 | 3/1/1 | 7.4 (6.9-8.1) | 10.3 | 3.9 (3.8-4) | 124 | 3.2 | 0 | 0 | 0 | 4.7 |
| D1 lower third + ticker | fork dev (a530602) | 31.9 (31.9-32) | 31.25 / 32 / 32.1 | 100 | 0/0/0 | 7.3 (6.9-8.1) | 10.1 | 3.7 (3.4-3.9) | 117 | -1.7 | 0 | 0 | 0 | 4.7 |
| D2 300 moving shapes | 7deec70 (baseline) | 31.9 (31.7-32) | 31.35 / 32 / 32.1 | 100 | 2/0/1 | 44.4 (41.6-46.1) | 91.8 | 21.1 (20.4-21.9) | 87 | 13.7 | 0 | 0 | 0 | 7.5 |
| D2 300 moving shapes | PR #11 (b384ff1) | 31.7 (31.5-31.9) | 31.45 / 32 / 41.9 | 100 | 4/1/1 | 45 (44.2-46.2) | 91.5 | 20.5 (20.2-20.9) | 84 | 13.4 | 0 | 0 | 0 | 8.4 |
| D2 300 moving shapes | fork dev (a530602) | 31.7 (31.6-31.8) | 31.48 / 32 / 32.2 | 100 | 3/2/2 | 45.1 (43.9-47.1) | 91.5 | 19.5 (19.2-19.7) | 84 | 8.1 | 0 | 0 | 0 | 8 |
| D3 text geometry | 7deec70 (baseline) | 31 (30.2-31.9) | 32.24 / 42.1 / 52.5 | 100 | 17/11/1 | 22 (20.8-22.9) | 17.5 | 5 (4.8-5.5) | 93 | 2.6 | 0 | 0 | 0 | 3.8 |
| D3 text geometry | PR #11 (b384ff1) | 30.9 (30.4-31.9) | 32.31 / 41.9 / 52.5 | 100 | 15/16/0 | 23.6 (21.5-24.6) | 18 | 5.1 (4.8-5.5) | 93 | 0.1 | 0 | 0 | 0 | 3.6 |
| D3 text geometry | fork dev (a530602) | 30.4 (29.7-30.8) | 32.94 / 42.3 / 62.8 | 100 | 23/14/12 | 21.9 (21.7-22.2) | 17.6 | 4.8 (4.6-5) | 96 | 2.9 | 0 | 0 | 0 | 3.4 |

**Variant B (shader layer + shader fill)**, mean of 3 rounds (min-max in brackets for fps, main-thread busy, GPU 3D):

| Design | Build | rAF fps | Frame mean / p95 / p99 ms | >16.7 ms % | >33 ms (n/run) | Main-thread busy % | GPU-proc CPU % | GPU 3D % (this process) | GPU mem MiB (this process) | nvidia-smi util delta | Draws/rAF | WebGL ctx | Copies/rAF | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D1 lower third + ticker | 7deec70 (baseline) | 31.8 (31.7-31.9) | 31.42 / 32 / 32.2 | 100 | 1/3/1 | 22.4 (21.9-23) | 22.6 | 8.5 (7.6-8.9) | 186 | 3.9 | 2.01 | 1 | 2.01 | 5.2 |
| D1 lower third + ticker | PR #11 (b384ff1) | 31.9 (31.8-32) | 31.32 / 32 / 32.1 | 100 | 1/1/1 | 8.7 (8.4-9) | 11.6 | 4.8 (4.5-5.4) | 164 | 2 | 2.01 | 2 | 0 | 5.2 |
| D1 lower third + ticker | fork dev (a530602) | 31.9 (31.9-32) | 31.28 / 32 / 32.2 | 100 | 1/0/0 | 8.8 (8.6-9.2) | 11.8 | 4.7 (4.5-5) | 162 | -1.4 | 2.01 | 2 | 0 | 5 |
| D2 300 moving shapes | 7deec70 (baseline) | 23.2 (22.7-23.7) | 43.24 / 63 / 63.3 | 100 | 88/94/82 | 99.8 (99.6-99.9) | 78.9 | 18.3 (17.8-18.7) | 190 | 8.7 | 2.02 | 1 | 2.02 | 8.2 |
| D2 300 moving shapes | PR #11 (b384ff1) | 31.9 (31.8-31.9) | 31.35 / 32 / 32.1 | 100 | 1/1/1 | 47.3 (45.2-49.4) | 92.5 | 20.8 (19.7-21.6) | 156 | 13.8 | 2.01 | 2 | 0 | 8.1 |
| D2 300 moving shapes | fork dev (a530602) | 31.8 (31.4-32) | 31.48 / 32 / 42.1 | 100 | 0/5/1 | 48.8 (47.3-50.6) | 94.8 | 20 (18.6-21) | 156 | 6.8 | 2.01 | 2 | 0 | 8.3 |
| D3 text geometry | 7deec70 (baseline) | 30.9 (30.7-31.4) | 32.33 / 32.1 / 62.6 | 100 | 12/13/6 | 48.3 (47.6-49.6) | 31.3 | 9.6 (9.2-9.9) | 258 | 7.4 | 2.01 | 1 | 2.01 | 5 |
| D3 text geometry | PR #11 (b384ff1) | 31.6 (31.4-31.7) | 31.65 / 32.1 / 52.5 | 100 | 6/4/2 | 24.7 (22.1-27.1) | 20.1 | 5.9 (5.7-6.1) | 213 | 0.7 | 2.01 | 2 | 0 | 4.7 |
| D3 text geometry | fork dev (a530602) | 30.5 (30-30.9) | 32.89 / 52 / 62.9 | 100 | 20/12/16 | 24.4 (23.4-25.6) | 20.1 | 6.3 (6-6.4) | 176 | 3.5 | 2.01 | 2 | 0 | 4.6 |

#### Mode B: uncapped rAF (--disable-gpu-vsync --disable-frame-rate-limit)


**Variant A (no shaders)**, mean of 3 rounds (min-max in brackets for fps, main-thread busy, GPU 3D):

| Design | Build | rAF fps | Frame mean / p95 / p99 ms | >16.7 ms % | >33 ms (n/run) | Main-thread busy % | GPU-proc CPU % | GPU 3D % (this process) | GPU mem MiB (this process) | nvidia-smi util delta | Draws/rAF | WebGL ctx | Copies/rAF | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D1 lower third + ticker | 7deec70 (baseline) | 789.8 (759.5-816.4) | 1.27 / 2.2 / 3.3 | 0 | 0/0/0 | 96.6 (93.1-98.4) | 203.9 | 42.6 (35.7-48.6) | 166 | 11.7 | 0 | 0 | 0 | 6.5 |
| D1 lower third + ticker | PR #11 (b384ff1) | 811.6 (770.9-890.4) | 1.24 / 2.2 / 3.1 | 0 | 0/1/0 | 95.8 (90.8-98.6) | 206.2 | 40.9 (35.8-49.4) | 165 | 12.2 | 0 | 0 | 0 | 6.7 |
| D1 lower third + ticker | fork dev (a530602) | 815.5 (790.6-850) | 1.23 / 2.1 / 2.7 | 0 | 0/0/0 | 98.4 (98.2-98.6) | 207.6 | 43.4 (38.6-52) | 168 | 19.1 | 0 | 0 | 0 | 6.8 |
| D2 300 moving shapes | 7deec70 (baseline) | 42.3 (39.9-45.6) | 23.73 / 133.1 / 150.8 | 14.9 | 47/39/45 | 51.9 (48.6-57) | 213 | 20 (19.2-20.9) | 124 | 5.6 | 0 | 0 | 0 | 8.5 |
| D2 300 moving shapes | PR #11 (b384ff1) | 42.9 (41.7-44.3) | 23.39 / 127.5 / 140.5 | 14.9 | 48/53/41 | 51.3 (48.4-56) | 213.3 | 19.7 (19.2-20) | 123 | 8.9 | 0 | 0 | 0 | 8.2 |
| D2 300 moving shapes | fork dev (a530602) | 43.3 (41.7-46.2) | 23.15 / 127.6 / 145.6 | 13.2 | 44/42/39 | 56.8 (55.4-59) | 213.4 | 20.2 (18.9-21.2) | 121 | 12 | 0 | 0 | 0 | 7.8 |
| D3 text geometry | 7deec70 (baseline) | 307 (280.3-344.4) | 3.28 / 17 / 18 | 5.9 | 20/20/20 | 73.8 (72.8-74.5) | 88.8 | 26.2 (23.5-27.8) | 106 | 7.8 | 0 | 0 | 0 | 4.2 |
| D3 text geometry | PR #11 (b384ff1) | 318.8 (302.9-345.4) | 3.15 / 17 / 18 | 5.8 | 19/20/20 | 73.6 (73.1-74.3) | 93.8 | 26.9 (23.6-28.8) | 105 | 16.1 | 0 | 0 | 0 | 4.7 |
| D3 text geometry | fork dev (a530602) | 291.2 (206.4-334.2) | 3.6 / 17.1 / 28.2 | 6.4 | 20/27/20 | 71.7 (68.1-73.6) | 88.6 | 26 (23.6-29.3) | 102 | -0.3 | 0 | 0 | 0 | 4.6 |

**Variant B (shader layer + shader fill)**, mean of 3 rounds (min-max in brackets for fps, main-thread busy, GPU 3D):

| Design | Build | rAF fps | Frame mean / p95 / p99 ms | >16.7 ms % | >33 ms (n/run) | Main-thread busy % | GPU-proc CPU % | GPU 3D % (this process) | GPU mem MiB (this process) | nvidia-smi util delta | Draws/rAF | WebGL ctx | Copies/rAF | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| D1 lower third + ticker | 7deec70 (baseline) | 130.3 (128.4-133.8) | 7.68 / 9.3 / 10.6 | 0.1 | 0/0/0 | 99.7 (99.6-99.7) | 92.9 | 31.4 (26.6-37.6) | 233 | 11.7 | 2.01 | 1 | 2.01 | 6.2 |
| D1 lower third + ticker | PR #11 (b384ff1) | 535.5 (402.5-672.8) | 1.95 / 2.8 / 3.6 | 0 | 0/0/0 | 91.8 (77.6-98.9) | 171.6 | 46.6 (42.4-54.9) | 222 | 18.4 | 2.01 | 2 | 0 | 7.3 |
| D1 lower third + ticker | fork dev (a530602) | 530.4 (363.2-638) | 2 / 2.9 / 3.7 | 0 | 0/0/0 | 91 (74.9-99) | 173.9 | 44.6 (41.7-48.7) | 221 | 15.8 | 2.01 | 2 | 0 | 7.5 |
| D2 300 moving shapes | 7deec70 (baseline) | 23.7 (22.1-26.4) | 42.61 / 51 / 58.3 | 100 | 200/224/222 | 99.9 (99.9-99.9) | 81.9 | 18.2 (17.2-20.1) | 195 | 9.4 | 2.03 | 1 | 2.03 | 8.8 |
| D2 300 moving shapes | PR #11 (b384ff1) | 43.4 (42.2-44.7) | 23.11 / 125.3 / 151.3 | 15.4 | 46/38/40 | 58 (55.7-61.9) | 213 | 20.8 (20.4-21.6) | 244 | 10.1 | 2.02 | 2 | 0 | 9.2 |
| D2 300 moving shapes | fork dev (a530602) | 45.1 (43.3-48.5) | 22.29 / 117.2 / 151.2 | 16.4 | 42/37/39 | 61.4 (60.1-63.8) | 213.3 | 20.5 (20.2-20.9) | 239 | 8.1 | 2.02 | 2 | 0 | 8.6 |
| D3 text geometry | 7deec70 (baseline) | 111.6 (105-118.2) | 8.99 / 14.5 / 63.3 | 2.4 | 20/20/20 | 99.7 (99.7-99.7) | 82.6 | 29.9 (26.3-32.5) | 260 | 7.2 | 2.01 | 1 | 2.01 | 4.7 |
| D3 text geometry | PR #11 (b384ff1) | 857.8 (799.3-889.6) | 1.17 / 3 / 4.3 | 0.3 | 20/20/20 | 97 (96.9-97) | 153.9 | 47.5 (40.2-51.4) | 293 | 35 | 2.01 | 2 | 0 | 5.2 |
| D3 text geometry | fork dev (a530602) | 865.7 (837.8-886.9) | 1.16 / 3 / 4.2 | 0.3 | 20/20/20 | 96.9 (96.5-97.3) | 153.8 | 48.5 (42.9-51.6) | 297 | 22.3 | 2 | 2 | 0 | 5 |

#### Regression check against the baseline (rule: WORSE/better only if the sign agrees in all 3 rounds and the mean gap exceeds the baseline spread; otherwise same)

| Mode | Variant | Design | Build | Metric | Baseline | Build | Diff | % | Baseline spread | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| capped | A | d1 | shader | busy | 7.57 | 7.4 | -0.17 | -2.2 | 2.1 | same |
| capped | A | d1 | shader | gpuCpu | 10.57 | 10.33 | -0.23 | -2.2 | 1.8 | same |
| capped | A | d1 | shader | gpu3d | 4.61 | 3.93 | -0.68 | -14.8 | 0.91 | same |
| capped | A | d1 | shader | fmean | 31.38 | 31.42 | 0.03 | 0.1 | 0.2 | same |
| capped | A | d1 | forkdev | busy | 7.57 | 7.33 | -0.23 | -3.1 | 2.1 | same |
| capped | A | d1 | forkdev | gpuCpu | 10.57 | 10.07 | -0.5 | -4.7 | 1.8 | same |
| capped | A | d1 | forkdev | gpu3d | 4.61 | 3.73 | -0.87 | -19 | 0.91 | same |
| capped | A | d1 | forkdev | fmean | 31.38 | 31.25 | -0.13 | -0.4 | 0.2 | same |
| capped | A | d2 | shader | busy | 44.37 | 45.03 | 0.67 | 1.5 | 4.5 | same |
| capped | A | d2 | shader | gpuCpu | 91.77 | 91.53 | -0.23 | -0.3 | 1.6 | same |
| capped | A | d2 | shader | gpu3d | 21.07 | 20.46 | -0.61 | -2.9 | 1.53 | same |
| capped | A | d2 | shader | fmean | 31.35 | 31.45 | 0.1 | 0.3 | 0.2 | same |
| capped | A | d2 | forkdev | busy | 44.37 | 45.13 | 0.77 | 1.7 | 4.5 | same |
| capped | A | d2 | forkdev | gpuCpu | 91.77 | 91.53 | -0.23 | -0.3 | 1.6 | same |
| capped | A | d2 | forkdev | gpu3d | 21.07 | 19.46 | -1.61 | -7.7 | 1.53 | better |
| capped | A | d2 | forkdev | fmean | 31.35 | 31.48 | 0.13 | 0.4 | 0.2 | same |
| capped | A | d3 | shader | busy | 21.97 | 23.57 | 1.6 | 7.3 | 2.1 | same |
| capped | A | d3 | shader | gpuCpu | 17.47 | 18.03 | 0.57 | 3.2 | 0.4 | WORSE |
| capped | A | d3 | shader | gpu3d | 5.04 | 5.08 | 0.04 | 0.8 | 0.69 | same |
| capped | A | d3 | shader | fmean | 32.24 | 32.31 | 0.07 | 0.2 | 1.65 | same |
| capped | A | d3 | forkdev | busy | 21.97 | 21.9 | -0.07 | -0.3 | 2.1 | same |
| capped | A | d3 | forkdev | gpuCpu | 17.47 | 17.6 | 0.13 | 0.8 | 0.4 | same |
| capped | A | d3 | forkdev | gpu3d | 5.04 | 4.78 | -0.26 | -5.2 | 0.69 | same |
| capped | A | d3 | forkdev | fmean | 32.24 | 32.94 | 0.7 | 2.2 | 1.65 | same |
| capped | B | d1 | shader | busy | 22.4 | 8.73 | -13.67 | -61 | 1.1 | better |
| capped | B | d1 | shader | gpuCpu | 22.6 | 11.63 | -10.97 | -48.5 | 1 | better |
| capped | B | d1 | shader | gpu3d | 8.46 | 4.8 | -3.65 | -43.2 | 1.32 | better |
| capped | B | d1 | shader | fmean | 31.42 | 31.32 | -0.1 | -0.3 | 0.2 | same |
| capped | B | d1 | forkdev | busy | 22.4 | 8.83 | -13.57 | -60.6 | 1.1 | better |
| capped | B | d1 | forkdev | gpuCpu | 22.6 | 11.77 | -10.83 | -47.9 | 1 | better |
| capped | B | d1 | forkdev | gpu3d | 8.46 | 4.71 | -3.74 | -44.3 | 1.32 | better |
| capped | B | d1 | forkdev | fmean | 31.42 | 31.28 | -0.13 | -0.4 | 0.2 | same |
| capped | B | d2 | shader | busy | 99.77 | 47.27 | -52.5 | -52.6 | 0.3 | better |
| capped | B | d2 | shader | gpuCpu | 78.9 | 92.47 | 13.57 | 17.2 | 2.1 | WORSE |
| capped | B | d2 | shader | gpu3d | 18.26 | 20.77 | 2.5 | 13.7 | 0.84 | WORSE |
| capped | B | d2 | shader | fmean | 43.24 | 31.35 | -11.89 | -27.5 | 1.81 | better |
| capped | B | d2 | forkdev | busy | 99.77 | 48.83 | -50.93 | -51.1 | 0.3 | better |
| capped | B | d2 | forkdev | gpuCpu | 78.9 | 94.77 | 15.87 | 20.1 | 2.1 | WORSE |
| capped | B | d2 | forkdev | gpu3d | 18.26 | 19.99 | 1.73 | 9.5 | 0.84 | WORSE |
| capped | B | d2 | forkdev | fmean | 43.24 | 31.48 | -11.75 | -27.2 | 1.81 | better |
| capped | B | d3 | shader | busy | 48.3 | 24.7 | -23.6 | -48.9 | 2 | better |
| capped | B | d3 | shader | gpuCpu | 31.27 | 20.07 | -11.2 | -35.8 | 1 | better |
| capped | B | d3 | shader | gpu3d | 9.6 | 5.9 | -3.7 | -38.5 | 0.68 | better |
| capped | B | d3 | shader | fmean | 32.33 | 31.65 | -0.68 | -2.1 | 0.73 | same |
| capped | B | d3 | forkdev | busy | 48.3 | 24.37 | -23.93 | -49.6 | 2 | better |
| capped | B | d3 | forkdev | gpuCpu | 31.27 | 20.1 | -11.17 | -35.7 | 1 | better |
| capped | B | d3 | forkdev | gpu3d | 9.6 | 6.25 | -3.35 | -34.9 | 0.68 | better |
| capped | B | d3 | forkdev | fmean | 32.33 | 32.89 | 0.57 | 1.8 | 0.73 | same |
| uncapped | A | d1 | shader | fps | 789.83 | 811.6 | 21.77 | 2.8 | 56.9 | same |
| uncapped | A | d1 | shader | busy | 96.57 | 95.83 | -0.73 | -0.8 | 5.3 | same |
| uncapped | A | d1 | shader | gpuCpu | 203.9 | 206.2 | 2.3 | 1.1 | 5.5 | same |
| uncapped | A | d1 | shader | gpu3d | 42.62 | 40.86 | -1.76 | -4.1 | 12.92 | same |
| uncapped | A | d1 | forkdev | fps | 789.83 | 815.53 | 25.7 | 3.3 | 56.9 | same |
| uncapped | A | d1 | forkdev | busy | 96.57 | 98.4 | 1.83 | 1.9 | 5.3 | same |
| uncapped | A | d1 | forkdev | gpuCpu | 203.9 | 207.57 | 3.67 | 1.8 | 5.5 | same |
| uncapped | A | d1 | forkdev | gpu3d | 42.62 | 43.37 | 0.75 | 1.8 | 12.92 | same |
| uncapped | A | d2 | shader | fps | 42.33 | 42.87 | 0.53 | 1.3 | 5.7 | same |
| uncapped | A | d2 | shader | busy | 51.87 | 51.3 | -0.57 | -1.1 | 8.4 | same |
| uncapped | A | d2 | shader | gpuCpu | 212.97 | 213.33 | 0.37 | 0.2 | 1.6 | same |
| uncapped | A | d2 | shader | gpu3d | 20 | 19.68 | -0.32 | -1.6 | 1.67 | same |
| uncapped | A | d2 | forkdev | fps | 42.33 | 43.33 | 1 | 2.4 | 5.7 | same |
| uncapped | A | d2 | forkdev | busy | 51.87 | 56.77 | 4.9 | 9.4 | 8.4 | same |
| uncapped | A | d2 | forkdev | gpuCpu | 212.97 | 213.37 | 0.4 | 0.2 | 1.6 | same |
| uncapped | A | d2 | forkdev | gpu3d | 20 | 20.19 | 0.19 | 1 | 1.67 | same |
| uncapped | A | d3 | shader | fps | 307.03 | 318.77 | 11.73 | 3.8 | 64.1 | same |
| uncapped | A | d3 | shader | busy | 73.8 | 73.63 | -0.17 | -0.2 | 1.7 | same |
| uncapped | A | d3 | shader | gpuCpu | 88.77 | 93.8 | 5.03 | 5.7 | 11 | same |
| uncapped | A | d3 | shader | gpu3d | 26.15 | 26.88 | 0.73 | 2.8 | 4.27 | same |
| uncapped | A | d3 | forkdev | fps | 307.03 | 291.17 | -15.87 | -5.2 | 64.1 | same |
| uncapped | A | d3 | forkdev | busy | 73.8 | 71.67 | -2.13 | -2.9 | 1.7 | same |
| uncapped | A | d3 | forkdev | gpuCpu | 88.77 | 88.63 | -0.13 | -0.2 | 11 | same |
| uncapped | A | d3 | forkdev | gpu3d | 26.15 | 25.97 | -0.18 | -0.7 | 4.27 | same |
| uncapped | B | d1 | shader | fps | 130.33 | 535.53 | 405.2 | 310.9 | 5.4 | better |
| uncapped | B | d1 | shader | busy | 99.67 | 91.8 | -7.87 | -7.9 | 0.1 | better |
| uncapped | B | d1 | shader | gpuCpu | 92.9 | 171.6 | 78.7 | 84.7 | 1.1 | WORSE |
| uncapped | B | d1 | shader | gpu3d | 31.41 | 46.57 | 15.16 | 48.2 | 10.95 | WORSE |
| uncapped | B | d1 | forkdev | fps | 130.33 | 530.43 | 400.1 | 307 | 5.4 | better |
| uncapped | B | d1 | forkdev | busy | 99.67 | 90.97 | -8.7 | -8.7 | 0.1 | better |
| uncapped | B | d1 | forkdev | gpuCpu | 92.9 | 173.93 | 81.03 | 87.2 | 1.1 | WORSE |
| uncapped | B | d1 | forkdev | gpu3d | 31.41 | 44.56 | 13.15 | 41.9 | 10.95 | WORSE |
| uncapped | B | d2 | shader | fps | 23.67 | 43.37 | 19.7 | 83.2 | 4.3 | better |
| uncapped | B | d2 | shader | busy | 99.9 | 58.03 | -41.87 | -41.9 | 0 | better |
| uncapped | B | d2 | shader | gpuCpu | 81.9 | 212.97 | 131.07 | 160 | 2.1 | WORSE |
| uncapped | B | d2 | shader | gpu3d | 18.18 | 20.84 | 2.65 | 14.6 | 2.99 | same |
| uncapped | B | d2 | forkdev | fps | 23.67 | 45.07 | 21.4 | 90.4 | 4.3 | better |
| uncapped | B | d2 | forkdev | busy | 99.9 | 61.43 | -38.47 | -38.5 | 0 | better |
| uncapped | B | d2 | forkdev | gpuCpu | 81.9 | 213.33 | 131.43 | 160.5 | 2.1 | WORSE |
| uncapped | B | d2 | forkdev | gpu3d | 18.18 | 20.48 | 2.3 | 12.6 | 2.99 | same |
| uncapped | B | d3 | shader | fps | 111.57 | 857.83 | 746.27 | 668.9 | 13.2 | better |
| uncapped | B | d3 | shader | busy | 99.7 | 96.97 | -2.73 | -2.7 | 0 | better |
| uncapped | B | d3 | shader | gpuCpu | 82.63 | 153.87 | 71.23 | 86.2 | 6.6 | WORSE |
| uncapped | B | d3 | shader | gpu3d | 29.86 | 47.48 | 17.62 | 59 | 6.23 | WORSE |
| uncapped | B | d3 | forkdev | fps | 111.57 | 865.7 | 754.13 | 675.9 | 13.2 | better |
| uncapped | B | d3 | forkdev | busy | 99.7 | 96.93 | -2.77 | -2.8 | 0 | better |
| uncapped | B | d3 | forkdev | gpuCpu | 82.63 | 153.8 | 71.17 | 86.1 | 6.6 | WORSE |
| uncapped | B | d3 | forkdev | gpu3d | 29.86 | 48.46 | 18.6 | 62.3 | 6.23 | WORSE |

#### Take Out / Take In cycle (default flags; In, then 2 x Out+In; 2.5 s each; GC before each reading)

| Design | Variant | Build | WebGL ctx created (In1 > In3) | Canvases in DOM (In1 > In3) | DOM nodes (In1 > In3) | JS heap MB after GC (In1 > In3) | GPU-proc mem MiB (In1 > In3) | Lost ctx | Console problems |
|---|---|---|---|---|---|---|---|---|---|
| D1 lower third + ticker | A | 7deec70 (baseline) | 0 > 0 | 0 > 0 | 113 > 113 | 4.4 > 4.2 | 130.2 > 140 | 0 | 0 |
| D1 lower third + ticker | A | PR #11 (b384ff1) | 0 > 0 | 0 > 0 | 113 > 113 | 3.8 > 4.2 | 143.4 > 137.7 | 0 | 0 |
| D1 lower third + ticker | A | fork dev (a530602) | 0 > 0 | 0 > 0 | 113 > 113 | 4.5 > 4.6 | 139.8 > 138.4 | 0 | 0 |
| D1 lower third + ticker | B | 7deec70 (baseline) | 1 > 1 | 2 > 2 | 146 > 146 | 5.7 > 5.6 | 214.4 > 204.6 | 0 | 0 |
| D1 lower third + ticker | B | PR #11 (b384ff1) | 2 > 2 | 2 > 2 | 146 > 146 | 5.9 > 5 | 187.2 > 179.5 | 0 | 0 |
| D1 lower third + ticker | B | fork dev (a530602) | 2 > 2 | 2 > 2 | 146 > 146 | 5 > 5.1 | 186.4 > 179.1 | 0 | 0 |
| D2 300 moving shapes | A | 7deec70 (baseline) | 0 > 0 | 0 > 0 | 101 > 101 | 8 > 8.5 | 140 > 119.5 | 0 | 0 |
| D2 300 moving shapes | A | PR #11 (b384ff1) | 0 > 0 | 0 > 0 | 101 > 101 | 7 > 8.3 | 106.2 > 106.6 | 0 | 0 |
| D2 300 moving shapes | A | fork dev (a530602) | 0 > 0 | 0 > 0 | 101 > 101 | 7 > 7.3 | 106.5 > 109.2 | 0 | 0 |
| D2 300 moving shapes | B | 7deec70 (baseline) | 1 > 1 | 2 > 2 | 134 > 134 | 10.2 > 8.4 | 215.9 > 215.6 | 0 | 0 |
| D2 300 moving shapes | B | PR #11 (b384ff1) | 2 > 2 | 2 > 2 | 134 > 134 | 7.6 > 9.5 | 189.4 > 183.3 | 0 | 0 |
| D2 300 moving shapes | B | fork dev (a530602) | 2 > 2 | 2 > 2 | 134 > 134 | 8.6 > 9.7 | 191.5 > 181.9 | 0 | 0 |
| D3 text geometry | A | 7deec70 (baseline) | 0 > 0 | 0 > 0 | 101 > 101 | 3.3 > 3.6 | 214.7 > 207.8 | 0 | 0 |
| D3 text geometry | A | PR #11 (b384ff1) | 0 > 0 | 0 > 0 | 101 > 101 | 3.3 > 3.4 | 190.2 > 214.2 | 0 | 0 |
| D3 text geometry | A | fork dev (a530602) | 0 > 0 | 0 > 0 | 101 > 101 | 3.4 > 3.6 | 215.8 > 215.1 | 0 | 0 |
| D3 text geometry | B | 7deec70 (baseline) | 1 > 1 | 2 > 2 | 134 > 134 | 4 > 5.5 | 354.1 > 344 | 0 | 0 |
| D3 text geometry | B | PR #11 (b384ff1) | 2 > 2 | 2 > 2 | 134 > 134 | 4.4 > 4.3 | 319.1 > 307 | 0 | 0 |
| D3 text geometry | B | fork dev (a530602) | 2 > 2 | 2 > 2 | 134 > 134 | 4.1 > 5 | 269.8 > 310.1 | 0 | 0 |
