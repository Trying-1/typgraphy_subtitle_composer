import json
import sys
import os
import subprocess
from faster_whisper import WhisperModel

# --- Configuration ---
INPUT_FILE = "p1_12.mp4"
# ---------------------

def extract_audio(video_path):
    """
    Extracts audio from video using ffmpeg.
    Returns the path to the extracted audio file.
    """
    audio_path = os.path.splitext(video_path)[0] + ".mp3"
    print(f"Extracting audio from {video_path}...")
    try:
        # -y to overwrite, -vn for no video, -acodec libmp3lame for mp3
        subprocess.run(["ffmpeg", "-y", "-i", video_path, "-vn", "-acodec", "libmp3lame", audio_path], 
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return audio_path
    except Exception as e:
        print(f"Error extracting audio: {e}")
        return None

def format_ass_time(seconds):
    """Formats seconds into H:MM:SS.CC for ASS files."""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    cs = int((seconds % 1) * 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def save_as_ass(data, output_path):
    """Saves transcription data to an ASS file."""
    header = [
        "[Script Info]",
        "Title: Whisper Export",
        "ScriptType: v4.00+",
        "PlayResX: 1920",
        "PlayResY: 1080",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,2,2,10,10,10,1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
    ]
    
    events = []
    for item in data:
        start = format_ass_time(item['start'])
        end = format_ass_time(item['end'])
        text = item['text'].replace("\n", "\\N")
        events.append(f"Dialogue: 0,{start},{end},Default,,0,0,0,,{text}")
        
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(header + events))

def transcribe_to_json(file_path, model_size="base", output_path=None):
    """
    Transcribes an audio (or video) file into a JSON and ASS format compatible with the Subtitle Composer.
    Automatically extracts audio from video if necessary.
    Requires: pip install faster-whisper
    """
    if not os.path.exists(file_path):
        print(f"Error: File {file_path} not found.")
        return

    # Check if input is a common video file
    video_exts = ['.mp4', '.mov', '.avi', '.mkv', '.webm']
    ext = os.path.splitext(file_path)[1].lower()
    
    process_file = file_path
    if ext in video_exts:
        extracted_audio = extract_audio(file_path)
        if extracted_audio:
            process_file = extracted_audio
        else:
            print("Failed to extract audio. Attempting to process video directly...")

    print(f"Loading Whisper model '{model_size}'...")
    # Change device to "cpu" if you don't have a CUDA-enabled GPU
    model = WhisperModel(model_size, device="auto", compute_type="float32")

    print(f"Transcribing {process_file}...")
    segments, info = model.transcribe(process_file, beam_size=5)

    subtitle_data = []
    
    print("\nDetected language: '%s' with probability %f" % (info.language, info.language_probability))

    for segment in segments:
        print("[%.2fs -> %.2fs] %s" % (segment.start, segment.end, segment.text))
        subtitle_data.append({
            "start": round(segment.start, 2),
            "end": round(segment.end, 2),
            "text": segment.text.strip()
        })

    if not output_path:
        base_path = os.path.splitext(file_path)[0]
        json_output = base_path + ".json"
        ass_output = base_path + ".ass"
    else:
        json_output = output_path
        ass_output = os.path.splitext(output_path)[0] + ".ass"

    with open(json_output, "w", encoding="utf-8") as f:
        json.dump(subtitle_data, f, indent=4, ensure_ascii=False)
    
    save_as_ass(subtitle_data, ass_output)

    print(f"\n✅ Transcription complete! Saved to:")
    print(f"  - {json_output}")
    print(f"  - {ass_output}")
    print("You can now import either of these directly into your Subtitle Composer.")

if __name__ == "__main__":
    if len(sys.argv) < 2 and not INPUT_FILE:
        print("Usage: python transcribe.py <path_to_audio_file> [model_size]")
        print("Model sizes: tiny, base, small, medium, large-v3")
    else:
        file_path = sys.argv[1] if len(sys.argv) > 1 else INPUT_FILE
        model = sys.argv[2] if len(sys.argv) > 2 else "base"
        transcribe_to_json(file_path, model)
