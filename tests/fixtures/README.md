# Original media fixture

`browser-capture.webm` is a small VP8 clip of a colored rectangle moving across a plain canvas. It was recorded with Edge's MediaRecorder for this project's media and playback tests. It contains no third-party footage, speech, or music.

Its container omits duration and reports a 1000 Hz timestamp clock in place of a reliable frame rate, making it useful for checking that the app preserves unknown metadata. The browser can still play and seek the clip. Recording a fresh capture in every headless test was unreliable, so tests use these fixed original bytes.
