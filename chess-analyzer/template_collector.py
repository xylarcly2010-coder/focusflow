#!/usr/bin/env python3
"""
Template Collector for Chess Screen Analyzer

This script helps you collect piece templates from a chessboard on screen.
Run it after calibrating the board region to extract 64 square templates
from a starting position (or any known position).
"""

import json
import os
import cv2
import numpy as np
import mss
from pathlib import Path


def load_config(config_path="config.json"):
    """Load configuration from JSON file."""
    with open(config_path, 'r') as f:
        return json.load(f)


def save_config(config, config_path="config.json"):
    """Save configuration to JSON file."""
    with open(config_path, 'w') as f:
        json.dump(config, f, indent=2)


def select_board_region():
    """Interactive board region selection using mouse."""
    print("=" * 60)
    print("BOARD REGION CALIBRATION")
    print("=" * 60)
    print("Instructions:")
    print("1. Position your chess board on screen (starting position preferred)")
    print("2. Press ENTER to start selection")
    print("3. Click and drag to select the EXACT 8x8 board area")
    print("4. Press ENTER to confirm, ESC to cancel")
    print()
    input("Press ENTER when ready...")
    
    with mss.mss() as sct:
        # Capture full screen
        monitor = sct.monitors[1]  # Primary monitor
        screenshot = np.array(sct.grab(monitor))
        screenshot = cv2.cvtColor(screenshot, cv2.COLOR_BGRA2BGR)
        
        # Let user select ROI
        cv2.namedWindow("Select Board Region", cv2.WINDOW_NORMAL)
        cv2.setWindowProperty("Select Board Region", cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
        cv2.imshow("Select Board Region", screenshot)
        
        roi = cv2.selectROI("Select Board Region", screenshot, fromCenter=False, showCrosshair=True)
        cv2.destroyAllWindows()
        
        if roi[2] == 0 or roi[3] == 0:
            print("Selection cancelled.")
            return None
        
        x, y, w, h = map(int, roi)
        print(f"Selected region: left={x}, top={y}, width={w}, height={h}")
        
        # Verify it's roughly square (8x8 board)
        aspect = w / h
        if not (0.9 <= aspect <= 1.1):
            print(f"WARNING: Aspect ratio is {aspect:.2f}, expected ~1.0 for square board")
            confirm = input("Continue anyway? (y/N): ")
            if confirm.lower() != 'y':
                return None
        
        return {"top": y, "left": x, "width": w, "height": h}


def extract_templates(board_region, output_dir="templates"):
    """Extract 64 square templates from the board region."""
    print("\n" + "=" * 60)
    print("EXTRACTING TEMPLATES")
    print("=" * 60)
    
    os.makedirs(output_dir, exist_ok=True)
    
    with mss.mss() as sct:
        monitor = {
            "top": board_region["top"],
            "left": board_region["left"],
            "width": board_region["width"],
            "height": board_region["height"]
        }
        screenshot = np.array(sct.grab(monitor))
        screenshot = cv2.cvtColor(screenshot, cv2.COLOR_BGRA2BGR)
    
    h, w = screenshot.shape[:2]
    square_h = h // 8
    square_w = w // 8
    
    print(f"Board size: {w}x{h}")
    print(f"Square size: {square_w}x{square_h}")
    print()
    print("You need to label each square. The board is scanned from WHITE's perspective:")
    print("  - Rank 8 (top): a8, b8, c8, d8, e8, f8, g8, h8")
    print("  - Rank 1 (bottom): a1, b1, c1, d1, e1, f1, g1, h1")
    print()
    print("Starting position should be:")
    print("  Rank 8: r n b q k b n r  (black pieces)")
    print("  Rank 7: p p p p p p p p  (black pawns)")
    print("  Rank 2: P P P P P P P P  (white pawns)")
    print("  Rank 1: R N B Q K B N R  (white pieces)")
    print()
    
    # Standard starting position mapping (white at bottom)
    starting_fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    board = {}
    
    # Parse FEN to get piece at each square
    import chess
    b = chess.Board(starting_fen)
    
    piece_symbols = {
        'P': 'wP', 'N': 'wN', 'B': 'wB', 'R': 'wR', 'Q': 'wQ', 'K': 'wK',
        'p': 'bP', 'n': 'bN', 'b': 'bB', 'r': 'bR', 'q': 'bQ', 'k': 'bK'
    }
    
    for rank in range(8):
        for file in range(8):
            square = chess.square(file, 7 - rank)  # rank 8 is index 0 in our capture
            piece = b.piece_at(square)
            if piece:
                board[(rank, file)] = piece_symbols[piece.symbol()]
            else:
                # Determine square color
                is_light = (rank + file) % 2 == 0
                board[(rank, file)] = 'empty_light' if is_light else 'empty_dark'
    
    templates_collected = {}
    
    for rank in range(8):
        for file in range(8):
            y1 = rank * square_h
            y2 = y1 + square_h
            x1 = file * square_w
            x2 = x1 + square_w
            
            square_img = screenshot[y1:y2, x1:x2].copy()
            label = board[(rank, file)]
            
            # Resize to standard template size (64x64)
            square_img = cv2.resize(square_img, (64, 64), interpolation=cv2.INTER_AREA)
            
            if label not in templates_collected:
                templates_collected[label] = []
            templates_collected[label].append(square_img)
            
            # Show the square for verification
            cv2.imshow(f"Square {chr(97+file)}{8-rank} -> {label}", square_img)
            cv2.waitKey(1)
    
    cv2.destroyAllWindows()
    
    # Average templates for each piece type
    print("\nAveraging templates...")
    for label, images in templates_collected.items():
        avg_template = np.mean(images, axis=0).astype(np.uint8)
        filename = f"{label}.png"
        filepath = os.path.join(output_dir, filename)
        cv2.imwrite(filepath, avg_template)
        print(f"  Saved: {filepath} ({len(images)} samples averaged)")
    
    print(f"\nAll templates saved to '{output_dir}/'")
    return True


def verify_templates(template_dir="templates"):
    """Verify all required templates exist."""
    required = [
        'wP', 'wN', 'wB', 'wR', 'wQ', 'wK',
        'bP', 'bN', 'bB', 'bR', 'bQ', 'bK',
        'empty_light', 'empty_dark'
    ]
    
    missing = []
    for req in required:
        if not os.path.exists(os.path.join(template_dir, f"{req}.png")):
            missing.append(req)
    
    if missing:
        print(f"Missing templates: {missing}")
        return False
    print("All templates present!")
    return True


def main():
    print("Chess Screen Analyzer - Template Collector")
    print("=" * 60)
    
    config = load_config()
    
    # Step 1: Calibrate board region if not done
    if not config.get("calibrated", False):
        print("Board not calibrated yet.")
        region = select_board_region()
        if region:
            config["board_region"] = region
            config["calibrated"] = True
            save_config(config)
            print("Board region saved to config.json")
        else:
            print("Calibration cancelled.")
            return
    else:
        print(f"Using calibrated region: {config['board_region']}")
        redo = input("Recalibrate? (y/N): ")
        if redo.lower() == 'y':
            region = select_board_region()
            if region:
                config["board_region"] = region
                save_config(config)
                print("Board region updated.")
    
    # Step 2: Extract templates
    print("\nMake sure the board shows the STARTING POSITION (white at bottom).")
    input("Press ENTER to capture templates...")
    
    if extract_templates(config["board_region"]):
        print("\n" + "=" * 60)
        print("SUCCESS! Templates collected.")
        print("=" * 60)
        verify_templates()
    else:
        print("Template extraction failed.")


if __name__ == "__main__":
    main()