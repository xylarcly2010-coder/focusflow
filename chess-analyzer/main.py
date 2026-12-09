#!/usr/bin/env python3
"""
Main Entry Point for Chess Screen Analyzer

Ties together vision, engine, and overlay components.
"""

import sys
import json
import os
import time
import chess
from pathlib import Path
from typing import Optional, Dict, Any

from PyQt6.QtWidgets import QApplication
from PyQt6.QtCore import QTimer, QObject, pyqtSignal, Qt

from vision import BoardAnalyzer, FenDebouncer
from engine import StockfishEngine, AnalysisResult
from overlay import OverlayManager


class ChessAnalyzer(QObject):
    """Main application controller."""
    
    # Signals for thread-safe UI updates
    status_update = pyqtSignal(str)
    analysis_update = pyqtSignal(object)
    
    def __init__(self, config_path: str = "config.json"):
        super().__init__()
        self.config_path = config_path
        self.config = self._load_config()
        
        # Components
        self.vision: Optional[BoardAnalyzer] = None
        self.engine: Optional[StockfishEngine] = None
        self.overlay: Optional[OverlayManager] = None
        self.debouncer = FenDebouncer(stability_frames=2, stability_time=0.5)
        
        # State
        self.running = False
        self.paused = self.config.get("paused", False)
        self.active_color = 'w'  # 'w' or 'b'
        self.last_analysis_time = 0
        self.analysis_interval = 1000  # ms between engine requests
        
        # Timer for vision loop
        self.vision_timer = QTimer()
        self.vision_timer.timeout.connect(self._vision_loop)
        self.vision_timer.setInterval(100)  # 10 FPS vision
        
        # Timer for engine throttling
        self.engine_timer = QTimer()
        self.engine_timer.timeout.connect(self._request_engine_analysis)
        self.engine_timer.setInterval(self.analysis_interval)
        self.engine_timer.setSingleShot(True)
        
        # Connect signals
        self.status_update.connect(self._on_status_update)
        self.analysis_update.connect(self._on_analysis_update)
    
    def _load_config(self) -> Dict:
        """Load configuration from JSON."""
        with open(self.config_path, 'r') as f:
            return json.load(f)
    
    def _save_config(self):
        """Save configuration to JSON."""
        with open(self.config_path, 'w') as f:
            json.dump(self.config, f, indent=2)
    
    def initialize(self) -> bool:
        """Initialize all components."""
        print("Initializing Chess Screen Analyzer...")
        
        # Check templates
        if not os.path.exists("templates"):
            print("ERROR: Templates directory not found!")
            print("Run 'python template_collector.py' first to calibrate and collect templates.")
            return False
        
        # Initialize vision
        region = self.config["board_region"]
        template_dir = "templates"
        orientation = self.config.get("orientation", "white_bottom")
        
        self.vision = BoardAnalyzer(region, template_dir, orientation)
        print("Vision initialized")
        
        # Initialize engine
        self.engine = StockfishEngine(self.config_path)
        self.engine.add_callback(self._engine_callback)
        
        if not self.engine.start():
            print("WARNING: Engine failed to start. Analysis will not be available.")
        else:
            print("Engine initialized")
        
        # Initialize overlay
        self.overlay = OverlayManager(self.config)
        self.overlay.set_status("Initializing...")
        print("Overlay initialized")
        
        # Connect overlay signals
        self.overlay.control_panel.recalibrate_requested.connect(self.recalibrate)
        self.overlay.control_panel.flip_board_requested.connect(self.flip_board)
        self.overlay.control_panel.pause_resume_requested.connect(self.toggle_pause)
        self.overlay.control_panel.depth_changed.connect(self.set_depth)
        self.overlay.control_panel.multipv_changed.connect(self.set_multipv)
        self.overlay.control_panel.quit_requested.connect(self.quit)
        
        return True
    
    def _engine_callback(self, result: AnalysisResult):
        """Callback for engine analysis results (runs in engine thread)."""
        # Emit signal to update UI in main thread
        self.analysis_update.emit(result)
    
    def _on_analysis_update(self, result: AnalysisResult):
        """Handle analysis result in main thread."""
        if self.overlay:
            self.overlay.update_analysis(result, self.vision)
    
    def _on_status_update(self, text: str):
        """Handle status update in main thread."""
        if self.overlay:
            self.overlay.set_status(text)
    
    def start(self):
        """Start the analyzer."""
        if self.running:
            return
        
        print("Starting analyzer...")
        self.running = True
        self.vision_timer.start()
        self.status_update.emit("Running - Press F8 to pause")
        self.overlay.set_paused(self.paused)
    
    def stop(self):
        """Stop the analyzer."""
        print("Stopping analyzer...")
        self.running = False
        self.vision_timer.stop()
        self.engine_timer.stop()
        
        if self.engine:
            self.engine.stop()
        
        if self.overlay:
            self.overlay.close()
    
    def _vision_loop(self):
        """Main vision processing loop."""
        if not self.running or self.paused or not self.vision:
            return
        
        # Analyze current frame
        state = self.vision.analyze_frame(self.active_color)
        
        if state:
            # Check if FEN is stable (debounced)
            stable_fen = self.debouncer.update(state.fen)
            
            if stable_fen:
                self.status_update.emit(f"Board stable: {stable_fen[:40]}...")
                self._request_engine_analysis(stable_fen)
            else:
                self.status_update.emit(f"Detecting... (confidence: {state.confidence:.2f})")
    
    def _request_engine_analysis(self, fen: str = None):
        """Request engine analysis (throttled)."""
        if not self.engine or self.paused:
            return
        
        if fen is None and self.vision and self.vision.stable_fen:
            fen = self.vision.stable_fen
        
        if fen:
            current_time = time.time() * 1000
            if current_time - self.last_analysis_time >= self.analysis_interval:
                self.last_analysis_time = current_time
                self.engine.analyze(fen, self.active_color)
                self.status_update.emit("Analyzing...")
            else:
                # Schedule for later
                remaining = self.analysis_interval - (current_time - self.last_analysis_time)
                self.engine_timer.start(int(remaining))
    
    def recalibrate(self):
        """Recalibrate board region."""
        print("Recalibration requested...")
        self.status_update.emit("Recalibrating... Run template_collector.py")
        
        # Stop vision temporarily
        was_running = self.running
        self.running = False
        self.vision_timer.stop()
        
        # Launch template collector
        import subprocess
        try:
            subprocess.Popen([sys.executable, "template_collector.py"])
        except Exception as e:
            print(f"Failed to launch template collector: {e}")
            self.status_update.emit("Recalibration failed")
        
        if was_running:
            QTimer.singleShot(1000, lambda: setattr(self, 'running', True))
            QTimer.singleShot(1000, self.vision_timer.start)
    
    def flip_board(self):
        """Flip board orientation."""
        self.active_color = 'b' if self.active_color == 'w' else 'w'
        new_orientation = "black_bottom" if self.active_color == 'b' else "white_bottom"
        
        if self.vision:
            self.vision.set_orientation(new_orientation)
        if self.overlay:
            self.overlay.set_orientation(new_orientation)
        
        self.config["orientation"] = new_orientation
        self._save_config()
        
        # Reset debouncer since board flipped
        self.debouncer.reset()
        if self.vision:
            self.vision.stable_fen = None
        
        self.status_update.emit(f"Board flipped - {new_orientation}")
        print(f"Board flipped to {new_orientation}")
    
    def toggle_pause(self):
        """Toggle pause/resume."""
        self.paused = not self.paused
        self.config["paused"] = self.paused
        self._save_config()
        
        if self.overlay:
            self.overlay.set_paused(self.paused)
        
        status = "Paused" if self.paused else "Running"
        self.status_update.emit(f"{status} - Press F8 to {'resume' if self.paused else 'pause'}")
        print(f"{status}")
    
    def set_depth(self, depth: int):
        """Set engine analysis depth."""
        if self.engine:
            self.engine.set_depth(depth)
        self.status_update.emit(f"Engine depth set to {depth}")
    
    def set_multipv(self, multipv: int):
        """Set engine MultiPV."""
        if self.engine:
            self.engine.set_multipv(multipv)
        self.status_update.emit(f"MultiPV set to {multipv}")
    
    def quit(self):
        """Quit the application."""
        print("Quit requested")
        self.stop()
        QApplication.quit()


def setup_hotkeys(analyzer: ChessAnalyzer):
    """Setup global hotkeys using pynput if available."""
    try:
        from pynput import keyboard
        
        def on_press(key):
            try:
                if key == keyboard.Key.f8:
                    analyzer.toggle_pause()
                elif key == keyboard.Key.f9:
                    analyzer.flip_board()
                elif key == keyboard.Key.f10:
                    analyzer.recalibrate()
                elif key == keyboard.Key.esc:
                    analyzer.quit()
            except:
                pass
        
        listener = keyboard.Listener(on_press=on_press)
        listener.start()
        return listener
    except ImportError:
        print("pynput not installed - hotkeys disabled. Install with: pip install pynput")
        return None


def main():
    """Main entry point."""
    # Ensure we're in the right directory
    script_dir = Path(__file__).parent
    os.chdir(script_dir)
    
    # Create QApplication
    app = QApplication(sys.argv)
    app.setApplicationName("Chess Screen Analyzer")
    app.setQuitOnLastWindowClosed(False)  # Keep running even if overlay closed
    
    # Create analyzer
    analyzer = ChessAnalyzer("config.json")
    
    if not analyzer.initialize():
        print("Initialization failed. Exiting.")
        return 1
    
    # Setup hotkeys
    hotkey_listener = setup_hotkeys(analyzer)
    
    # Start analyzer
    analyzer.start()
    
    print("=" * 60)
    print("Chess Screen Analyzer is running!")
    print("=" * 60)
    print("Hotkeys:")
    print("  F8  - Pause/Resume")
    print("  F9  - Flip Board")
    print("  F10 - Recalibrate")
    print("  Esc - Quit")
    print("=" * 60)
    print("Control panel is visible on the right side of the board.")
    print("Move arrows and evaluation bar are drawn on the board overlay.")
    print("=" * 60)
    
    # Run application
    exit_code = app.exec()
    
    # Cleanup
    if hotkey_listener:
        hotkey_listener.stop()
    analyzer.stop()
    
    return exit_code


if __name__ == "__main__":
    sys.exit(main())