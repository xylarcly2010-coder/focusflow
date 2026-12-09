# Chess Screen Analyzer

Real-time chess screen analyzer with transparent overlay assistant. Captures your chess board from screen, recognizes pieces using template matching, analyzes positions with Stockfish, and displays best moves as arrows directly on the board.

## Features

- **Screen Capture**: Fast, low-latency capture using `mss`
- **Piece Recognition**: Template matching with normalized cross-correlation (works across board themes)
- **Engine Analysis**: Stockfish via UCI protocol, asynchronous (non-blocking UI)
- **Transparent Overlay**: Click-through, always-on-top PyQt6 overlay with:
  - Green arrow for best move
  - Blue/yellow arrows for 2nd/3rd best moves
  - Evaluation bar on left edge
- **Control Panel**: Floating HUD for recalibration, board flip, pause, depth adjustment
- **Hotkeys**: F8 (pause), F9 (flip), F10 (recalibrate), Esc (quit)

## Requirements

- Python 3.10+
- Windows (tested), Linux, or macOS
- Stockfish binary

## Installation

### 1. Clone/Download
```bash
cd chess-analyzer
```

### 2. Install Python Dependencies
```bash
pip install -r requirements.txt
```

### 3. Install Stockfish

**Windows:**
1. Download from https://stockfishchess.org/download/
2. Extract `stockfish-windows-x86-64-avx2.exe` (or similar)
3. Rename to `stockfish.exe` and place in the `chess-analyzer` folder
4. Or update `config.json` with the full path

**Linux:**
```bash
sudo apt install stockfish
# Then update config.json: "stockfish_path": "/usr/games/stockfish"
```

**macOS:**
```bash
brew install stockfish
# Then update config.json: "stockfish_path": "/opt/homebrew/bin/stockfish"
```

### 4. (Optional) Install pynput for Global Hotkeys
```bash
pip install pynput
```
Without this, hotkeys only work when the control panel has focus.

## Quick Start (30-Second Calibration)

### Step 1: Run Template Collector
```bash
python template_collector.py
```

### Step 2: Select Board Region
1. Position your chess website/app so the **entire 8×8 board** is visible
2. Press **ENTER** in the console
3. A fullscreen window appears - **click and drag** to select the exact board bounds
4. Press **ENTER** to confirm, **ESC** to cancel

### Step 3: Capture Templates
1. Make sure the board shows the **STARTING POSITION** (white pieces at bottom)
2. Press **ENTER** in the console
3. The script captures all 64 squares and saves averaged templates to `templates/`

### Step 4: Run the Analyzer
```bash
python main.py
```

A transparent overlay appears on your board with a control panel on the right.

## Usage

### Hotkeys (Global with pynput)
| Key | Action |
|-----|--------|
| **F8** | Pause/Resume analysis |
| **F9** | Flip board (White↔Black at bottom) |
| **F10** | Recalibrate (launches template_collector.py) |
| **Esc** | Quit application |

### Control Panel Buttons
- **Recalibrate Board** - Re-run board selection & template collection
- **Flip Board** - Toggle orientation (White at bottom / Black at bottom)
- **Pause/Resume** - Toggle live scanning
- **Depth Slider** - Stockfish search depth (5-25, default 15)
- **Lines Slider** - Number of top moves to show (1-5, default 3)
- **Show Evaluation Bar** - Toggle left-side advantage bar
- **Show Move Arrows** - Toggle move arrows on board
- **Quit** - Exit application

### Overlay Visuals
- **Green Arrow** (thick): Best move
- **Blue Arrow** (medium): 2nd best move
- **Yellow Arrow** (thin): 3rd best move
- **Left Bar**: Evaluation (+ = White advantage, - = Black advantage)
  - Green fill = White winning
  - Red fill = Black winning
  - Center line = Equal
  - Text shows centipawns (e.g., `+1.45`) or mate (e.g., `M3`)

## Configuration

Edit `config.json` for persistent settings:

```json
{
  "board_region": { "top": 100, "left": 100, "width": 640, "height": 640 },
  "stockfish_path": "stockfish.exe",
  "engine_depth": 15,
  "multipv": 3,
  "orientation": "white_bottom",
  "paused": false,
  "show_evaluation_bar": true,
  "show_arrows": true,
  "arrow_colors": {
    "best": [0, 255, 0, 255],
    "second": [0, 100, 255, 180],
    "third": [255, 200, 0, 180]
  },
  "calibrated": true,
  "hotkeys": { "pause_resume": "F8", "flip_board": "F9", "recalibrate": "F10", "quit": "Escape" }
}
```

## Troubleshooting

### "Templates directory not found"
Run `python template_collector.py` first.

### "Stockfish not found"
1. Download Stockfish
2. Place `stockfish.exe` in the project folder
3. Or update `stockfish_path` in `config.json`

### Piece recognition is wrong
1. Ensure board is calibrated tightly (no borders/coordinates included)
2. Re-run template collector with good lighting/contrast
3. Try different board themes - templates are theme-specific
4. The template matcher works best with the same theme used during collection

### Overlay not appearing / wrong position
- Check `board_region` in `config.json` matches your screen coordinates
- Recalibrate with F10
- On multi-monitor setups, ensure the board is on the primary monitor

### Engine not analyzing
- Check Stockfish path in config
- Look for "Engine error" in console output
- Ensure `python-chess` version is compatible

### High CPU usage
- Reduce vision timer interval in `main.py` (default 100ms = 10 FPS)
- Increase engine analysis interval (default 1000ms)
- Lower engine depth

## How It Works

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Screen    │────▶│   Vision    │────▶│   Engine    │
│  Capture    │     │  (8×8 grid, │     │ (Stockfish) │
│   (mss)     │     │  template   │     │  UCI async  │
└─────────────┘     │  matching)  │     └──────┬──────┘
                    └──────┬──────┘            │
                           ▼                   ▼
                    ┌─────────────┐     ┌─────────────┐
                    │   Overlay   │◀────│  Analysis   │
                    │ (PyQt6,     │     │  Results    │
                    │  click-thru)│     │  (MultiPV)  │
                    └─────────────┘     └─────────────┘
```

1. **Capture**: `mss` grabs the calibrated board region at ~10 FPS
2. **Slice**: Image divided into 64 equal squares
3. **Match**: Each square compared against 14 templates (12 pieces + 2 empty) using `cv2.matchTemplate` (TM_CCOEFF_NORMED)
4. **FEN**: Detected pieces assembled into FEN string, validated with `python-chess`
5. **Debounce**: FEN must be stable for 2 consecutive frames + 500ms before analysis
6. **Analyze**: Stockfish runs in background thread, returns top 3 lines
7. **Draw**: Overlay renders arrows and evaluation bar at board coordinates

## File Structure

```
chess-analyzer/
├── main.py              # Entry point, ties everything together
├── config.json          # Persistent settings
├── requirements.txt     # Python dependencies
├── template_collector.py# Calibration & template extraction tool
├── vision.py            # Screen capture, slicing, template matching, FEN builder
├── engine.py            # Async Stockfish UCI wrapper (QThread)
├── overlay.py           # PyQt6 transparent overlay & control panel
├── templates/           # Piece template images (auto-generated)
│   ├── wP.png, wN.png, ...
│   ├── bP.png, bN.png, ...
│   ├── empty_light.png
│   └── empty_dark.png
└── README.md            # This file
```

## Customization

### Change Arrow Colors
Edit `arrow_colors` in `config.json` (RGBA values 0-255).

### Adjust Debouncing
In `vision.py`, modify `FenDebouncer` parameters:
```python
self.debouncer = FenDebouncer(stability_frames=2, stability_time=0.5)
```

### Change Vision FPS
In `main.py`:
```python
self.vision_timer.setInterval(100)  # ms between captures
```

### Change Engine Throttle
In `main.py`:
```python
self.analysis_interval = 1000  # ms between engine requests
```

## License

MIT License - Feel free to modify and distribute.

## Credits

- [Stockfish](https://stockfishchess.org/) - Chess engine
- [python-chess](https://python-chess.readthedocs.io/) - Chess library
- [mss](https://python-mss.readthedocs.io/) - Screen capture
- [OpenCV](https://opencv.org/) - Computer vision
- [PyQt6](https://www.riverbankcomputing.com/software/pyqt/) - GUI framework