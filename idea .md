I want a specialized, distraction-free "Subtitle Composer" rather than a heavy video editor.
The goal is a lightweight Electron app where the workflow is:
 * Load your audio.
 * Type your text as you listen.
 * Map the text to a timeline using simple click-and-drag or keyboard shortcuts.
 * Live Preview with your specific custom fonts to see exactly how the final "burned-in" look will appear.
Since you are prioritizing a "lightweight" feel, here is how we can structure the logic to keep it snappy:
1. The Core Interface (The "Trimming" Logic)
To keep the app fast, we’ll use a Dual-Pane Layout:
 * Top Pane: A live preview of the text overlaid on a canvas or div. This uses your @font-face custom CSS so you see the exact typography.
 * Bottom Pane: The Timeline. Instead of a complex multi-track system, we use a single "Subtitle Track."
2. Minimalist Tech Stack
To keep the Electron footprint as small as possible, I recommend avoiding heavy frameworks (like React or Angular) and sticking to Vanilla JavaScript with these two light libraries:
 * Wavesurfer.js: This is essential. It handles the audio decoding and draws a waveform. It allows you to "see" the silence between words, making it 10x faster to align your text.
 * FontFaceObserver: A tiny utility to ensure your custom font is actually loaded into the app's memory before you start rendering the preview.
3. The "Sync-on-Tap" Workflow
Since you are typing the text yourself, the fastest way to align them is a "Tap to Start / Tap to End" system:
 * You type the sentence: "The quick brown fox."
 * You hit Play.
 * You tap 'S' when you hear the word "The."
 * You tap 'E' when the sentence ends.
 * The app automatically creates the block on the timeline for that duration.
4. Implementation Structure
Your project folder would look like this:
 * main.js: Handles the Electron window and file system (saving your SRT/ASS files).
 * index.html: The UI layout.
 * renderer.js: The "brain" that connects the Audio API to the Timeline.
 * styles.css: Where you define your Custom Font variables.
How to handle the "Custom Font" part:
In your CSS, you'll simply point to your local font file:
@font-face {
  font-family: 'MyCustomFont';
  src: url('path/to/your-font.ttf');
}

#preview-text {
  font-family: 'MyCustomFont';
  font-size: 48px;
  color: white;
  text-shadow: 2px 2px 4px rgba(0,0,0,0.8); /* Standard subtitle styling */
}

Would you like me to generate the actual boilerplate code (the main.js and renderer.js) so you can copy-paste it into a folder and see it run immediately?
