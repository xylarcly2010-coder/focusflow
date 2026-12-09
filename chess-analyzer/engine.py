#!/usr/bin/env python3
"""
Engine Module for Chess Screen Analyzer

Asynchronous Stockfish UCI wrapper using QThread for non-blocking analysis.
"""

import chess
import chess.engine
import json
import os
from typing import Optional, List, Dict, Any
from dataclasses import dataclass
from PyQt6.QtCore import QThread, pyqtSignal, QObject, QMutex, QWaitCondition
import time


@dataclass
class AnalysisResult:
    """Result from engine analysis."""
    fen: str
    best_move: Optional[chess.Move]
    pv: List[chess.Move]  # Principal variation
    score_cp: Optional[int]  # Centipawn score from White's perspective
    score_mate: Optional[int]  # Mate in N moves
    multipv: List[Dict[str, Any]]  # Top N lines
    depth: int
    nodes: int
    time_ms: int
    timestamp: float


class EngineWorker(QObject):
    """Worker object for running Stockfish in a thread."""
    
    analysis_complete = pyqtSignal(object)  # AnalysisResult
    error_occurred = pyqtSignal(str)
    engine_ready = pyqtSignal()
    
    def __init__(self, stockfish_path: str, depth: int = 15, multipv: int = 3):
        super().__init__()
        self.stockfish_path = stockfish_path
        self.depth = depth
        self.multipv = multipv
        self.engine: Optional[chess.engine.SimpleEngine] = None
        self.running = False
        self.pending_fen = None
        self.pending_fen_lock = QMutex()
        self.condition = QWaitCondition()
        self.active_color = 'w'
    
    def start_engine(self):
        """Start the Stockfish engine."""
        try:
            if not os.path.exists(self.stockfish_path):
                self.error_occurred.emit(f"Stockfish not found at: {self.stockfish_path}")
                return
            
            self.engine = chess.engine.SimpleEngine.popen_uci(self.stockfish_path)
            self.engine.configure({"MultiPV": self.multipv})
            self.running = True
            self.engine_ready.emit()
            self._process_loop()
        except Exception as e:
            self.error_occurred.emit(f"Failed to start engine: {str(e)}")
    
    def _process_loop(self):
        """Main processing loop - runs in the thread."""
        while self.running:
            self.pending_fen_lock.lock()
            if self.pending_fen is None:
                # Wait for work or timeout
                self.condition.wait(self.pending_fen_lock, 100)
                self.pending_fen_lock.unlock()
                continue
            
            fen = self.pending_fen
            self.pending_fen = None
            self.pending_fen_lock.unlock()
            
            if not self.running:
                break
            
            self._analyze_position(fen)
    
    def _analyze_position(self, fen: str):
        """Analyze a single position."""
        if not self.engine:
            return
        
        try:
            board = chess.Board(fen)
            
            # Set active color
            board.turn = chess.WHITE if self.active_color == 'w' else chess.BLACK
            
            # Analyze with depth limit
            info = self.engine.analyse(
                board,
                chess.engine.Limit(depth=self.depth),
                multipv=self.multipv
            )
            
            # Process results
            if isinstance(info, list):
                # MultiPV returns list
                multipv_results = []
                best_result = info[0]
                
                for i, res in enumerate(info):
                    pv = res.get("pv", [])
                    score = res.get("score")
                    
                    score_cp = None
                    score_mate = None
                    if score:
                        if score.is_mate():
                            score_mate = score.mate()
                        else:
                            score_cp = score.score()
                    
                    multipv_results.append({
                        "rank": i + 1,
                        "pv": pv,
                        "score_cp": score_cp,
                        "score_mate": score_mate,
                        "depth": res.get("depth", 0),
                        "nodes": res.get("nodes", 0)
                    })
                
                best_pv = best_result.get("pv", [])
                best_move = best_pv[0] if best_pv else None
                score = best_result.get("score")
                score_cp = score.score() if score and not score.is_mate() else None
                score_mate = score.mate() if score and score.is_mate() else None
            else:
                # Single PV
                pv = info.get("pv", [])
                best_move = pv[0] if pv else None
                score = info.get("score")
                score_cp = score.score() if score and not score.is_mate() else None
                score_mate = score.mate() if score and score.is_mate() else None
                multipv_results = [{
                    "rank": 1,
                    "pv": pv,
                    "score_cp": score_cp,
                    "score_mate": score_mate,
                    "depth": info.get("depth", 0),
                    "nodes": info.get("nodes", 0)
                }]
            
            result = AnalysisResult(
                fen=fen,
                best_move=best_move,
                pv=best_pv if 'best_pv' in locals() else pv,
                score_cp=score_cp,
                score_mate=score_mate,
                multipv=multipv_results,
                depth=info.get("depth", self.depth) if not isinstance(info, list) else info[0].get("depth", self.depth),
                nodes=info.get("nodes", 0) if not isinstance(info, list) else info[0].get("nodes", 0),
                time_ms=int(time.time() * 1000),
                timestamp=time.time()
            )
            
            self.analysis_complete.emit(result)
            
        except Exception as e:
            self.error_occurred.emit(f"Analysis error: {str(e)}")
    
    def analyze(self, fen: str, active_color: str = 'w'):
        """Request analysis of a position (non-blocking)."""
        self.active_color = active_color
        self.pending_fen_lock.lock()
        self.pending_fen = fen
        self.condition.wakeOne()
        self.pending_fen_lock.unlock()
    
    def set_depth(self, depth: int):
        """Set analysis depth."""
        self.depth = depth
    
    def set_multipv(self, multipv: int):
        """Set MultiPV."""
        self.multipv = multipv
        if self.engine:
            try:
                self.engine.configure({"MultiPV": multipv})
            except:
                pass
    
    def stop(self):
        """Stop the worker and engine."""
        self.running = False
        self.condition.wakeAll()
        if self.engine:
            try:
                self.engine.quit()
            except:
                pass
            self.engine = None


class EngineThread(QThread):
    """QThread wrapper for EngineWorker."""
    
    def __init__(self, stockfish_path: str, depth: int = 15, multipv: int = 3):
        super().__init__()
        self.worker = EngineWorker(stockfish_path, depth, multipv)
        self.worker.moveToThread(self)
        self.started.connect(self.worker.start_engine)
    
    def analyze(self, fen: str, active_color: str = 'w'):
        """Request analysis."""
        self.worker.analyze(fen, active_color)
    
    def set_depth(self, depth: int):
        """Set analysis depth."""
        self.worker.set_depth(depth)
    
    def set_multipv(self, multipv: int):
        """Set MultiPV."""
        self.worker.set_multipv(multipv)
    
    def shutdown(self):
        """Shutdown engine and thread."""
        self.worker.stop()
        self.quit()
        self.wait(3000)


class StockfishEngine:
    """High-level interface for Stockfish engine management."""
    
    def __init__(self, config_path: str = "config.json"):
        self.config_path = config_path
        self.config = self._load_config()
        self.thread: Optional[EngineThread] = None
        self.latest_result: Optional[AnalysisResult] = None
        self.callbacks = []
    
    def _load_config(self) -> Dict:
        """Load configuration."""
        with open(self.config_path, 'r') as f:
            return json.load(f)
    
    def _save_config(self):
        """Save configuration."""
        with open(self.config_path, 'w') as f:
            json.dump(self.config, f, indent=2)
    
    def start(self) -> bool:
        """Start the engine thread."""
        stockfish_path = self.config.get("stockfish_path", "stockfish.exe")
        depth = self.config.get("engine_depth", 15)
        multipv = self.config.get("multipv", 3)
        
        if not os.path.exists(stockfish_path):
            print(f"Stockfish not found at: {stockfish_path}")
            print("Please download Stockfish and update config.json")
            return False
        
        self.thread = EngineThread(stockfish_path, depth, multipv)
        self.thread.worker.analysis_complete.connect(self._on_analysis_complete)
        self.thread.worker.error_occurred.connect(self._on_error)
        self.thread.worker.engine_ready.connect(self._on_engine_ready)
        self.thread.start()
        return True
    
    def _on_engine_ready(self):
        """Called when engine is ready."""
        print("Stockfish engine ready")
    
    def _on_error(self, error: str):
        """Handle engine errors."""
        print(f"Engine error: {error}")
    
    def _on_analysis_complete(self, result: AnalysisResult):
        """Handle completed analysis."""
        self.latest_result = result
        for callback in self.callbacks:
            try:
                callback(result)
            except Exception as e:
                print(f"Callback error: {e}")
    
    def add_callback(self, callback):
        """Add callback for analysis results."""
        self.callbacks.append(callback)
    
    def remove_callback(self, callback):
        """Remove callback."""
        if callback in self.callbacks:
            self.callbacks.remove(callback)
    
    def analyze(self, fen: str, active_color: str = 'w'):
        """Request analysis of a position."""
        if self.thread and self.thread.isRunning():
            self.thread.analyze(fen, active_color)
    
    def set_depth(self, depth: int):
        """Set analysis depth."""
        self.config["engine_depth"] = depth
        self._save_config()
        if self.thread:
            self.thread.set_depth(depth)
    
    def set_multipv(self, multipv: int):
        """Set MultiPV."""
        self.config["multipv"] = multipv
        self._save_config()
        if self.thread:
            self.thread.set_multipv(multipv)
    
    def get_latest_result(self) -> Optional[AnalysisResult]:
        """Get the latest analysis result."""
        return self.latest_result
    
    def stop(self):
        """Stop the engine."""
        if self.thread:
            self.thread.shutdown()
            self.thread = None
    
    def update_stockfish_path(self, path: str):
        """Update Stockfish path and restart."""
        self.config["stockfish_path"] = path
        self._save_config()
        self.stop()
        self.start()


def test_engine():
    """Test function for engine module."""
    import sys
    from PyQt6.QtWidgets import QApplication
    
    app = QApplication.instance() or QApplication(sys.argv)
    
    engine = StockfishEngine("config.json")
    
    def on_result(result):
        print(f"Analysis complete:")
        print(f"  Best move: {result.best_move}")
        print(f"  Score CP: {result.score_cp}")
        print(f"  Score Mate: {result.score_mate}")
        print(f"  PV: {result.pv}")
        for mpv in result.multipv:
            print(f"  MPV {mpv['rank']}: {mpv['pv']} (cp={mpv['score_cp']}, mate={mpv['score_mate']})")
        app.quit()
    
    engine.add_callback(on_result)
    
    if engine.start():
        # Test with starting position
        test_fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        engine.analyze(test_fen)
        app.exec()
    else:
        print("Failed to start engine")
    
    engine.stop()


if __name__ == "__main__":
    test_engine()