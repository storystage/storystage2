# The reference devices, and how they've done

The two devices that StoryStage 2 is measured on (workplan 1.1, issue [6](https://github.com/storystage/storystage2/issues/6)), with the runs so far. Numbers only, and no personal data.

| | Chromebook | iPad |
|---|---|---|
| Model | Acer Chromebook Spin 314 | iPad, 9th generation (A2602, Wi-Fi) |
| Processor, memory | Intel N100, 4 GB | Apple A13, 3 GB |
| System in the runs | ChromeOS, Chrome | iPadOS 27.3.1, Safari 27.3.1 |
| Chosen | By 23 December 2026 | 1 January 2027 |
| Runs | [M1, 23 December 2026](../test/results/M1-2026-12-23.md) | Below |

## The iPad, 1 January 2027

The stage's test page, in Safari, at 938 × 528. Runs 1 to 5 are of build 631859a, run 6 of c0e16a5. Frames a second are given at the low and the standard quality.

| Run | Graphics | Result | Figures |
|---|---|---|---|
| 1. A new stage, again and again | WebGPU | **Failed at the tenth new stage:** the graphics were lost | Stages 1 to 9: 59.9 to 60.9 frames a second |
| 2. The same | WebGL 2 | Passed, 30 of 30 | 57.3 to 60.7; slowest frame 23 ms |
| 3. 16 people | WebGPU | Passed | 60 low, 60 standard |
| 4. 16 people | WebGL 2 | Passed | 60.1 low, 53.4 standard; slowest frame 20 ms |
| 5. The whole list | WebGL 2 | Passed | 1 to 12 people: 59.4 to 60.1; 16 people: 59.9 low, 54.6 standard; 8 knights: 59.8 |
| 6. Twenty visits between the Production stage and the Screening room | WebGL 2 | Passed, 20 of 20 | 60.1 to 60.4. Production stage ready in 4.5 s the first time, then about 1 s; Screening room in 2.2 to 2.5 s |

**So** every iPad and iPhone draws with WebGL 2 (#1815), which is a little slower with 16 people at standard quality and never lost its graphics.

**The public version that day, 0.1.4,** still draws with WebGPU. It closed after about five changes between the two views, with no message. Memory is the likely cause, but it isn't proved. Exporting at 1080p seemed to close Safari too, and a 720p film finished: one try each, cause unknown. So films made on an iPad or an iPhone are 720p (#1823) until newer iPads are tried.

## Macs

GitHub's Macs only, on 1 January 2027: macOS 15.8.3, 26.7.3 and 27.0.1. None of them offered WebGPU, and WebGL 2 passed 30 of 30 new stages on all three. On macOS 26 and 27 the frame rate fell to about 30 a second after a minute without a touch. Safari on a Mac and the Mac app draw with WebGL 2 as a precaution (#1825). **No real Mac has been tried.**

## Still to do

- The full app on the iPad, on the day of the release: 20 changes between the two views, the export's sizes, and one short film.
- The sound sheet, [ipad-sound.md](../test/ipad-sound.md).
- A 15-minute film on the Chromebook, which stays at 10 minutes until one passes.
- "Low" quality, tried on both.
- Spike 1.9 (AR), which needs the iPad.
