import json
import sys
import os

# --- Configuration ---
INPUT_FILE = "p1_12.json"
# ---------------------

def format_ass_time(seconds):
    """Formats seconds into H:MM:SS.CC for ASS files."""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    cs = int((seconds % 1) * 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def json_to_ass(json_path, output_path=None):
    """Converts a Subtitle Composer JSON file to an ASS file."""
    if not os.path.exists(json_path):
        print(f"Error: File {json_path} not found.")
        return

    try:
        with open(json_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        print(f"Error reading JSON: {e}")
        return

    header = [
        "[Script Info]",
        "Title: JSON to ASS Conversion",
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
        start_time = item.get('start', 0)
        end_time = item.get('end', start_time + item.get('duration', 0))
        
        start = format_ass_time(start_time)
        end = format_ass_time(end_time)
        text = item.get('text', '').replace("\n", "\\N")
        
        tags = ""
        if 'x' in item and 'y' in item:
            ass_x = round((item['x'] / 100) * 1920)
            ass_y = round((item['y'] / 100) * 1080)
            tags += f"\\pos({ass_x},{ass_y})"
        
        if 'color' in item:
            hx = item['color'].lstrip('#')
            if len(hx) == 6 or len(hx) == 8:
                r, g, b = hx[0:2], hx[2:4], hx[4:6]
                tags += f"\\c&H{b}{g}{r}&"
                if len(hx) == 8:
                    aHex = hx[6:8]
                    ass_a = format(255 - int(aHex, 16), '02X')
                    tags += f"\\1a&H{ass_a}&"
                
        if 'fontSize' in item and item['fontSize'] != 32:
            ass_size = round(item['fontSize'] * (50/32))
            tags += f"\\fs{ass_size}"
            
        final_tags = f"{{{tags}}}" if tags else ""
        events.append(f"Dialogue: 0,{start},{end},Default,,0,0,0,,{final_tags}{text}")
        
    if not output_path:
        output_path = os.path.splitext(json_path)[0] + ".ass"

    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(header + events))

    print(f"✅ Conversion complete! Saved to: {output_path}")

if __name__ == "__main__":
    if len(sys.argv) < 2 and not INPUT_FILE:
        print("Usage: python json_to_ass.py <path_to_json_file> [output_path]")
    else:
        json_file = sys.argv[1] if len(sys.argv) > 1 else INPUT_FILE
        out_file = sys.argv[2] if len(sys.argv) > 2 else None
        json_to_ass(json_file, out_file)
