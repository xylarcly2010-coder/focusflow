#!/usr/bin/env python3
"""
Vision Module for Chess Screen Analyzer

Handles screen capture, 8x8 grid slicing, template matching,
FEN building, and frame debouncing.
"""

import cv2
import numpy as np
import mss
import chess
import time
import os
from pathlib import Path
from typing import Optional, Tuple, List, Dict
from dataclasses import dataclass
from collections import deque


@dataclass
class BoardState:
    """Represents the current board state."""
    fen: str
    board_array: np.ndarray  # 8x8 array of piece codes
    confidence: float
    timestamp: float


class TemplateMatcher:
    """Template matching for chess piece recognition."""
    
    PIECE_CODES = {
        'wP': 1, 'wN': 2, 'wB': 3, 'wR': 4, 'wQ': 5, 'wK': 6,
        'bP': 7, 'bN': 8, 'bB': 9, 'bR': 10, 'bQ': 11, 'bK': 12,
        'empty_light': 0, 'empty_dark': 0
    }
    
    CODE_TO_FEN = {
        1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q', 6: 'K',
        7: 'p', 8: 'n', 9: 'b', 10: 'r', 11: 'q', 12: 'k',
        0: ' '
    }
    
    def __init__(self, template_dir: str = "templates", template_size: int = 64):
        self.template_dir = Path(template_dir)
        self.template_size = template_size
        self.templates = {}
        self.template_images = {}
        self._load_templates()
    
    def _load_templates(self):
        """Load all template images."""
        required = [
            'wP', 'wN', 'wB', 'wR', 'wQ', 'wK',
            'bP', 'bN', 'bB', 'bR', 'bQ', 'bK',
            'empty_light', 'empty_dark'
        ]
        
        for name in required:
            path = self.template_dir / f"{name}.png"
            if path.exists():
                img = cv2.imread(str(path), cv2.IMREAD_COLOR)
                if img is not None:
                    img = cv2.resize(img, (self.template_size, self.template_size))
                    self.template_images[name] = img
                    # Pre-compute for matchTemplate
                    self.templates[name] = img.astype(np.float32)
                else:
                    print(f"Warning: Failed to load template {path}")
            else:
                print(f"Warning: Missing template {path}")
    
    def match_square(self, square_img: np.ndarray) -> Tuple[str, float]:
        """
        Match a square image against all templates.
        Returns (best_match_name, confidence_score).
        """
        if square_img.shape[:2] != (self.template_size, self.template_size):
            square_img = cv2.resize(square_img, (self.template_size, self.template_size))
        
        square_float = square_img.astype(np.float32)
        best_score = -1.0
        best_match = 'empty_light'
        
        for name, template in self.templates.items():
            # Normalized cross-correlation
            result = cv2.matchTemplate(square_float, template, cv2.TM_CCOEFF_NORMED)
            score = result[0, 0]
            
            if score > best_score:
                best_score = score
                best_match = name
        
        return best_match, best_score


class ScreenCapture:
    """Fast screen capture using mss."""
    
    def __init__(self, region: Dict[str, int]):
        self.region = region
        self.sct = mss.mss()
        self.monitor = {
            "top": region["top"],
            "left": region["left"],
            "width": region["width"],
            "height": region["height"]
        }
    
    def capture(self) -> np.ndarray:
        """Capture the board region and return as BGR numpy array."""
        screenshot = np.array(self.sct.grab(self.monitor))
        # Convert BGRA to BGR
        return cv2.cvtColor(screenshot, cv2.COLOR_BGRA2BGR)
    
    def update_region(self, region: Dict[str, int]):
        """Update capture region."""
        self.region = region
        self.monitor = {
            "top": region["top"],
            "left": region["left"],
            "width": region["width"],
            "height": region["height"]
        }


class BoardAnalyzer:
    """Analyzes chess board from screen captures."""
    
    def __init__(self, region: Dict[str, int], template_dir: str = "templates", 
                 orientation: str = "white_bottom"):
        self.capture = ScreenCapture(region)
        self.matcher = TemplateMatcher(template_dir)
        self.orientation = orientation  # "white_bottom" or "black_bottom"
        self.template_size = 64
        
        # Debouncing
        self.history = deque(maxlen=3)
        self.stable_fen = None
        self.last_fen = None
        self.last_change_time = 0
        self.stability_threshold = 0.5  # seconds
        self.min_stable_frames = 2
    
    def set_orientation(self, orientation: str):
        """Set board orientation."""
        self.orientation = orientation
    
    def slice_board(self, board_img: np.ndarray) -> List[np.ndarray]:
        """Slice board image into 64 squares."""
        h, w = board_img.shape[:2]
        square_h = h // 8
        square_w = w // 8
        
        squares = []
        for rank in range(8):
            for file in range(8):
                y1 = rank * square_h
                y2 = y1 + square_h
                x1 = file * square_w
                x2 = x1 + square_w
                square = board_img[y1:y2, x1:x2]
                squares.append(square)
        
        return squares
    
    def squares_to_board_array(self, squares: List[np.ndarray]) -> np.ndarray:
        """Convert 64 squares to 8x8 board array with piece codes."""
        board = np.zeros((8, 8), dtype=np.int8)
        
        for idx, square in enumerate(squares):
            rank = idx // 8
            file = idx % 8
            
            name, confidence = self.matcher.match_square(square)
            code = self.matcher.PIECE_CODES.get(name, 0)
            
            # Map to array coordinates based on orientation
            if self.orientation == "white_bottom":
                # White at bottom: rank 0 = rank 8 (top of image)
                array_rank = rank
                array_file = file
            else:
                # Black at bottom: flip both axes
                array_rank = 7 - rank
                array_file = 7 - file
            
            board[array_rank, array_file] = code
        
        return board
    
    def board_array_to_fen(self, board_array: np.ndarray, active_color: str = 'w') -> str:
        """Convert 8x8 board array to FEN string."""
        fen_parts = []
        
        for rank in range(8):
            rank_str = ""
            empty_count = 0
            
            for file in range(8):
                code = board_array[rank, file]
                piece = self.matcher.CODE_TO_FEN.get(code, ' ')
                
                if piece == ' ':
                    empty_count += 1
                else:
                    if empty_count > 0:
                        rank_str += str(empty_count)
                        empty_count = 0
                    rank_str += piece
            
            if empty_count > 0:
                rank_str += str(empty_count)
            
            fen_parts.append(rank_str)
        
        board_fen = "/".join(fen_parts)
        
        # Add active color
        fen = f"{board_fen} {active_color}"
        
        # Add castling rights (simplified - assume all available if pieces in place)
        castling = ""
        # White king side
        if board_array[7, 4] == 6 and board_array[7, 7] == 4:
            castling += "K"
        # White queen side
        if board_array[7, 4] == 6 and board_array[7, 0] == 4:
            castling += "Q"
        # Black king side
        if board_array[0, 4] == 12 and board_array[0, 7] == 10:
            castling += "k"
        # Black queen side
        if board_array[0, 4] == 12 and board_array[0, 0] == 10:
            castling += "q"
        
        if not castling:
            castling = "-"
        fen += f" {castling}"
        
        # En passant (simplified - not detecting)
        fen += " -"
        
        # Halfmove clock and fullmove number (defaults)
        fen += " 0 1"
        
        return fen
    
    def validate_fen(self, fen: str) -> bool:
        """Validate FEN using python-chess."""
        try:
            board = chess.Board(fen)
            return board.is_valid()
        except:
            return False
    
    def analyze_frame(self, active_color: str = 'w') -> Optional[BoardState]:
        """Analyze a single frame and return board state if stable."""
        # Capture
        board_img = self.capture.capture()
        
        # Slice into squares
        squares = self.slice_board(board_img)
        
        # Match templates
        board_array = self.squares_to_board_array(squares)
        
        # Generate FEN
        fen = self.board_array_to_fen(board_array, active_color)
        
        # Validate
        if not self.validate_fen(fen):
            return None
        
        # Calculate confidence (average of all square confidences)
        confidences = []
        for square in squares:
            _, conf = self.matcher.match_square(square)
            confidences.append(conf)
        avg_confidence = np.mean(confidences)
        
        # Debouncing logic
        current_time = time.time()
        
        if fen == self.last_fen:
            # Same FEN as last frame
            if current_time - self.last_change_time >= self.stability_threshold:
                if self.stable_fen != fen:
                    self.stable_fen = fen
                    return BoardState(fen=fen, board_array=board_array, 
                                     confidence=avg_confidence, timestamp=current_time)
        else:
            # FEN changed
            self.last_fen = fen
            self.last_change_time = current_time
        
        return None
    
    def force_analyze(self, active_color: str = 'w') -> Optional[BoardState]:
        """Force analysis without debouncing (for manual trigger)."""
        board_img = self.capture.capture()
        squares = self.slice_board(board_img)
        board_array = self.squares_to_board_array(squares)
        fen = self.board_array_to_fen(board_array, active_color)
        
        if not self.validate_fen(fen):
            return None
        
        confidences = []
        for square in squares:
            _, conf = self.matcher.match_square(square)
            confidences.append(conf)
        avg_confidence = np.mean(confidences)
        
        self.stable_fen = fen
        self.last_fen = fen
        return BoardState(fen=fen, board_array=board_array, 
                         confidence=avg_confidence, timestamp=time.time())
    
    def update_region(self, region: Dict[str, int]):
        """Update capture region."""
        self.capture.update_region(region)
    
    def get_square_coords(self, square_idx: int) -> Tuple[int, int, int, int]:
        """Get pixel coordinates of a square in the captured board image."""
        board_img = self.capture.capture()
        h, w = board_img.shape[:2]
        square_h = h // 8
        square_w = w // 8
        
        rank = square_idx // 8
        file = square_idx % 8
        
        if self.orientation == "white_bottom":
            # Rank 0 is top of image (rank 8)
            y1 = rank * square_h
            x1 = file * square_w
        else:
            # Flipped
            y1 = (7 - rank) * square_h
            x1 = (7 - file) * square_w
        
        return x1, y1, square_w, square_h
    
    def board_to_screen_coords(self, square_idx: int) -> Tuple[int, int]:
        """Convert square index to screen coordinates (center of square)."""
        board_img = self.capture.capture()
        h, w = board_img.shape[:2]
        square_h = h // 8
        square_w = w // 8
        
        rank = square_idx // 8
        file = square_idx % 8
        
        if self.orientation == "white_bottom":
            x = self.capture.region["left"] + file * square_w + square_w // 2
            y = self.capture.region["top"] + rank * square_h + square_h // 2
        else:
            x = self.capture.region["left"] + (7 - file) * square_w + square_w // 2
            y = self.capture.region["top"] + (7 - rank) * square_h + square_h // 2
        
        return x, y


class FenDebouncer:
    """Debounces FEN changes to avoid mid-move detection."""
    
    def __init__(self, stability_frames: int = 2, stability_time: float = 0.5):
        self.stability_frames = stability_frames
        self.stability_time = stability_time
        self.last_fen = None
        self.stable_fen = None
        self.frame_count = 0
        self.last_change_time = 0
    
    def update(self, fen: str) -> Optional[str]:
        """
        Update with new FEN. Returns stable FEN if detected, None otherwise.
        """
        current_time = time.time()
        
        if fen == self.last_fen:
            self.frame_count += 1
            if (self.frame_count >= self.stability_frames and 
                current_time - self.last_change_time >= self.stability_time):
                if self.stable_fen != fen:
                    self.stable_fen = fen
                    return fen
        else:
            self.last_fen = fen
            self.frame_count = 1
            self.last_change_time = current_time
        
        return None
    
    def reset(self):
        """Reset debouncer state."""
        self.last_fen = None
        self.stable_fen = None
        self.frame_count = 0
        self.last_change_time = 0
    
    def force_stable(self, fen: str) -> str:
        """Force a FEN to be considered stable."""
        self.stable_fen = fen
        self.last_fen = fen
        return fen


def test_vision():
    """Test function for vision module."""
    print("Testing vision module...")
    
    # Check if templates exist
    if not os.path.exists("templates"):
        print("Templates directory not found. Run template_collector.py first.")
        return
    
    # Test with a sample region
    region = {"top": 100, "left": 100, "width": 640, "height": 640}
    analyzer = BoardAnalyzer(region, "templates")
    
    print("Capturing board...")
    state = analyzer.force_analyze()
    
    if state:
        print(f"FEN: {state.fen}")
        print(f"Confidence: {state.confidence:.3f}")
        print("Board array:")
        print(state.board_array)
    else:
        print("Failed to analyze board")


if __name__ == "__main__":
    test_vision()