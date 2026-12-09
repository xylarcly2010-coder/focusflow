#!/usr/bin/env python3
"""
Overlay Module for Chess Screen Analyzer

PyQt6 transparent click-through overlay with arrow rendering and control HUD.
"""

import sys
import math
from typing import Optional, List, Tuple, Dict, Any
from dataclasses import dataclass
from PyQt6.QtCore import (Qt, QRect, QPoint, QSize, QTimer, pyqtSignal, 
                          QObject, QPropertyAnimation, QEasingCurve, QThread)
from PyQt6.QtGui import (QPainter, QPen, QBrush, QColor, QFont, QPolygon, 
                         QPainterPath, QLinearGradient, QRadialGradient, QCursor)
from PyQt6.QtWidgets import (QWidget, QApplication, QVBoxLayout, QHBoxLayout,
                             QPushButton, QSlider, QLabel, QCheckBox, QGroupBox,
                             QFrame, QSizePolicy, QSpacerItem)


@dataclass
class ArrowData:
    """Data for drawing an arrow."""
    from_square: Tuple[int, int]  # (x, y) center of from square
    to_square: Tuple[int, int]    # (x, y) center of to square
    color: QColor
    width: int
    label: str = ""


@dataclass
class EvaluationData:
    """Evaluation bar data."""
    score_cp: Optional[int] = None
    score_mate: Optional[int] = None
    max_cp: int = 1000  # Cap for visualization


class ControlPanel(QWidget):
    """Floating control panel for the overlay."""
    
    recalibrate_requested = pyqtSignal()
    flip_board_requested = pyqtSignal()
    pause_resume_requested = pyqtSignal()
    depth_changed = pyqtSignal(int)
    multipv_changed = pyqtSignal(int)
    quit_requested = pyqtSignal()
    show_eval_changed = pyqtSignal(bool)
    show_arrows_changed = pyqtSignal(bool)
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowFlags(
            Qt.WindowType.Tool | 
            Qt.WindowType.FramelessWindowHint | 
            Qt.WindowType.WindowStaysOnTopHint
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setFixedWidth(220)
        self._setup_ui()
        self._apply_style()
    
    def _setup_ui(self):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(8)
        
        # Title
        title = QLabel("♟ Chess Analyzer")
        title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        title.setFont(QFont("Segoe UI", 12, QFont.Weight.Bold))
        title.setStyleSheet("color: #ffffff; padding: 5px;")
        layout.addWidget(title)
        
        # Separator
        sep = QFrame()
        sep.setFrameShape(QFrame.Shape.HLine)
        sep.setStyleSheet("color: #555555;")
        layout.addWidget(sep)
        
        # Board Controls Group
        board_group = QGroupBox("Board")
        board_group.setFont(QFont("Segoe UI", 9, QFont.Weight.Bold))
        board_layout = QVBoxLayout(board_group)
        board_layout.setSpacing(6)
        
        self.btn_recalibrate = QPushButton("🔧 Recalibrate Board (F10)")
        self.btn_recalibrate.clicked.connect(self.recalibrate_requested.emit)
        board_layout.addWidget(self.btn_recalibrate)
        
        self.btn_flip = QPushButton("🔄 Flip Board (F9)")
        self.btn_flip.clicked.connect(self.flip_board_requested.emit)
        board_layout.addWidget(self.btn_flip)
        
        self.btn_pause = QPushButton("⏸ Pause/Resume (F8)")
        self.btn_pause.clicked.connect(self.pause_resume_requested.emit)
        board_layout.addWidget(self.btn_pause)
        
        layout.addWidget(board_group)
        
        # Engine Controls Group
        engine_group = QGroupBox("Engine")
        engine_group.setFont(QFont("Segoe UI", 9, QFont.Weight.Bold))
        engine_layout = QVBoxLayout(engine_group)
        engine_layout.setSpacing(6)
        
        # Depth slider
        depth_layout = QHBoxLayout()
        depth_layout.addWidget(QLabel("Depth:"))
        self.lbl_depth = QLabel("15")
        self.lbl_depth.setFixedWidth(30)
        self.lbl_depth.setAlignment(Qt.AlignmentFlag.AlignRight)
        depth_layout.addWidget(self.lbl_depth)
        engine_layout.addLayout(depth_layout)
        
        self.slider_depth = QSlider(Qt.Orientation.Horizontal)
        self.slider_depth.setRange(5, 25)
        self.slider_depth.setValue(15)
        self.slider_depth.valueChanged.connect(self._on_depth_changed)
        engine_layout.addWidget(self.slider_depth)
        
        # MultiPV slider
        mpv_layout = QHBoxLayout()
        mpv_layout.addWidget(QLabel("Lines:"))
        self.lbl_mpv = QLabel("3")
        self.lbl_mpv.setFixedWidth(30)
        self.lbl_mpv.setAlignment(Qt.AlignmentFlag.AlignRight)
        mpv_layout.addWidget(self.lbl_mpv)
        engine_layout.addLayout(mpv_layout)
        
        self.slider_mpv = QSlider(Qt.Orientation.Horizontal)
        self.slider_mpv.setRange(1, 5)
        self.slider_mpv.setValue(3)
        self.slider_mpv.valueChanged.connect(self._on_mpv_changed)
        engine_layout.addWidget(self.slider_mpv)
        
        layout.addWidget(engine_group)
        
        # Display Options Group
        display_group = QGroupBox("Display")
        display_group.setFont(QFont("Segoe UI", 9, QFont.Weight.Bold))
        display_layout = QVBoxLayout(display_group)
        display_layout.setSpacing(6)
        
        self.chk_eval = QCheckBox("Show Evaluation Bar")
        self.chk_eval.setChecked(True)
        self.chk_eval.toggled.connect(self.show_eval_changed.emit)
        display_layout.addWidget(self.chk_eval)
        
        self.chk_arrows = QCheckBox("Show Move Arrows")
        self.chk_arrows.setChecked(True)
        self.chk_arrows.toggled.connect(self.show_arrows_changed.emit)
        display_layout.addWidget(self.chk_arrows)
        
        layout.addWidget(display_group)
        
        # Separator
        sep2 = QFrame()
        sep2.setFrameShape(QFrame.Shape.HLine)
        sep2.setStyleSheet("color: #555555;")
        layout.addWidget(sep2)
        
        # Quit button
        self.btn_quit = QPushButton("❌ Quit (Esc)")
        self.btn_quit.clicked.connect(self.quit_requested.emit)
        self.btn_quit.setStyleSheet("""
            QPushButton {
                background-color: #cc3333;
                color: white;
                font-weight: bold;
                padding: 8px;
                border-radius: 4px;
            }
            QPushButton:hover {
                background-color: #ff4444;
            }
        """)
        layout.addWidget(self.btn_quit)
        
        # Status label
        self.lbl_status = QLabel("Status: Initializing...")
        self.lbl_status.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.lbl_status.setStyleSheet("color: #aaaaaa; font-size: 10px;")
        layout.addWidget(self.lbl_status)
    
    def _apply_style(self):
        self.setStyleSheet("""
            QWidget {
                background-color: rgba(30, 30, 40, 0.95);
                color: #ffffff;
                border-radius: 8px;
                border: 1px solid #444455;
            }
            QGroupBox {
                font-weight: bold;
                border: 1px solid #444455;
                border-radius: 4px;
                margin-top: 8px;
                padding-top: 8px;
            }
            QGroupBox::title {
                subcontrol-origin: margin;
                left: 10px;
                padding: 0 4px;
                color: #cccccc;
            }
            QPushButton {
                background-color: #444466;
                color: #ffffff;
                border: 1px solid #555577;
                border-radius: 4px;
                padding: 6px 10px;
                font-size: 11px;
            }
            QPushButton:hover {
                background-color: #555588;
                border: 1px solid #666699;
            }
            QPushButton:pressed {
                background-color: #333355;
            }
            QSlider::groove:horizontal {
                border: 1px solid #444455;
                height: 6px;
                background: #222233;
                border-radius: 3px;
            }
            QSlider::handle:horizontal {
                background: #6688cc;
                border: 1px solid #7799dd;
                width: 14px;
                height: 14px;
                margin: -5px 0;
                border-radius: 7px;
            }
            QSlider::handle:horizontal:hover {
                background: #7799ee;
            }
            QCheckBox {
                spacing: 6px;
                font-size: 11px;
            }
            QCheckBox::indicator {
                width: 14px;
                height: 14px;
                border: 1px solid #555577;
                border-radius: 3px;
                background: #222233;
            }
            QCheckBox::indicator:checked {
                background: #6688cc;
                border: 1px solid #7799dd;
            }
            QLabel {
                color: #ffffff;
            }
        """)
    
    def _on_depth_changed(self, value: int):
        self.lbl_depth.setText(str(value))
        self.depth_changed.emit(value)
    
    def _on_mpv_changed(self, value: int):
        self.lbl_mpv.setText(str(value))
        self.multipv_changed.emit(value)
    
    def set_status(self, text: str):
        self.lbl_status.setText(f"Status: {text}")
    
    def set_paused(self, paused: bool):
        self.btn_pause.setText(("▶ Resume" if paused else "⏸ Pause") + " (F8)")


class BoardOverlay(QWidget):
    """Transparent click-through overlay for drawing arrows and evaluation bar."""
    
    def __init__(self, board_rect: QRect, parent=None):
        super().__init__(parent)
        self.board_rect = board_rect
        self.arrows: List[ArrowData] = []
        self.evaluation: Optional[EvaluationData] = None
        self.show_eval = True
        self.show_arrows = True
        self.square_size = board_rect.width() // 8
        self.orientation = "white_bottom"  # "white_bottom" or "black_bottom"
        
        # Overlay window flags - click-through, always on top, frameless
        self.setWindowFlags(
            Qt.WindowType.WindowTransparentForInput |
            Qt.WindowType.WindowStaysOnTopHint |
            Qt.WindowType.FramelessWindowHint |
            Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setAttribute(Qt.WidgetAttribute.WA_NoSystemBackground)
        self.setGeometry(board_rect)
    
    def update_board_rect(self, rect: QRect):
        """Update board rectangle."""
        self.board_rect = rect
        self.square_size = rect.width() // 8
        self.setGeometry(rect)
        self.update()
    
    def set_orientation(self, orientation: str):
        """Set board orientation."""
        self.orientation = orientation
        self.update()
    
    def set_arrows(self, arrows: List[ArrowData]):
        """Set arrows to draw."""
        self.arrows = arrows
        self.update()
    
    def set_evaluation(self, eval_data: Optional[EvaluationData]):
        """Set evaluation data."""
        self.evaluation = eval_data
        self.update()
    
    def set_show_eval(self, show: bool):
        self.show_eval = show
        self.update()
    
    def set_show_arrows(self, show: bool):
        self.show_arrows = show
        self.update()
    
    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
        
        if self.show_arrows:
            self._draw_arrows(painter)
        
        if self.show_eval and self.evaluation:
            self._draw_evaluation_bar(painter)
    
    def _draw_arrows(self, painter: QPainter):
        """Draw move arrows on the board."""
        for arrow in self.arrows:
            self._draw_arrow(painter, arrow)
    
    def _draw_arrow(self, painter: QPainter, arrow: ArrowData):
        """Draw a single arrow with arrowhead."""
        x1, y1 = arrow.from_square
        x2, y2 = arrow.to_square
        
        # Calculate angle
        dx = x2 - x1
        dy = y2 - y1
        dist = math.hypot(dx, dy)
        
        if dist < 1:
            return
        
        # Shorten arrow slightly to not cover piece centers
        shorten = self.square_size * 0.15
        ux = dx / dist
        uy = dy / dist
        
        start_x = x1 + ux * shorten
        start_y = y1 + uy * shorten
        end_x = x2 - ux * shorten
        end_y = y2 - uy * shorten
        
        # Arrow shaft
        pen = QPen(arrow.color, arrow.width, Qt.PenStyle.SolidLine, 
                   Qt.PenCapStyle.RoundCap, Qt.PenJoinStyle.RoundJoin)
        painter.setPen(pen)
        painter.drawLine(int(start_x), int(start_y), int(end_x), int(end_y))
        
        # Arrowhead
        head_size = max(arrow.width * 2.5, 12)
        angle = math.atan2(dy, dx)
        
        # Arrowhead points
        head_angle = math.pi / 6  # 30 degrees
        p1_x = end_x - head_size * math.cos(angle - head_angle)
        p1_y = end_y - head_size * math.sin(angle - head_angle)
        p2_x = end_x - head_size * math.cos(angle + head_angle)
        p2_y = end_y - head_size * math.sin(angle + head_angle)
        
        head_path = QPainterPath()
        head_path.moveTo(end_x, end_y)
        head_path.lineTo(p1_x, p1_y)
        head_path.lineTo(p2_x, p2_y)
        head_path.closeSubpath()
        
        painter.fillPath(head_path, arrow.color)
        
        # Draw label if present
        if arrow.label:
            mid_x = (start_x + end_x) / 2
            mid_y = (start_y + end_y) / 2
            
            font = QFont("Segoe UI", 9, QFont.Weight.Bold)
            painter.setFont(font)
            
            # Text background
            metrics = painter.fontMetrics()
            text_rect = metrics.boundingRect(arrow.label)
            text_rect.moveCenter(QPoint(int(mid_x), int(mid_y - 15)))
            
            bg_rect = text_rect.adjusted(-4, -2, 4, 2)
            painter.fillRect(bg_rect, QColor(0, 0, 0, 180))
            painter.setPen(QPen(QColor(255, 255, 255, 230)))
            painter.drawText(text_rect, Qt.AlignmentFlag.AlignCenter, arrow.label)
    
    def _draw_evaluation_bar(self, painter: QPainter):
        """Draw evaluation bar on left side of board."""
        eval_data = self.evaluation
        if not eval_data:
            return
        
        bar_width = 14
        bar_height = self.board_rect.height()
        bar_x = 0
        bar_y = 0
        
        # Background
        bg_rect = QRect(bar_x, bar_y, bar_width, bar_height)
        painter.fillRect(bg_rect, QColor(20, 20, 30, 200))
        painter.setPen(QPen(QColor(60, 60, 80), 1))
        painter.drawRect(bg_rect)
        
        # Calculate fill position
        # Score from White's perspective: + = White advantage, - = Black advantage
        # Map to 0-1 range where 0.5 = equal
        if eval_data.score_mate is not None:
            # Mate score - show as full bar
            if eval_data.score_mate > 0:
                fill_ratio = 0.95  # White mating
            else:
                fill_ratio = 0.05  # Black mating
        elif eval_data.score_cp is not None:
            # Centipawn score - sigmoid mapping
            cp = max(-eval_data.max_cp, min(eval_data.max_cp, eval_data.score_cp))
            # Sigmoid: 0.5 at 0, approaches 1 for large positive, 0 for large negative
            fill_ratio = 1 / (1 + math.exp(-cp / 300))
        else:
            fill_ratio = 0.5
        
        # Fill from middle (equal) outward
        mid_y = bar_y + bar_height // 2
        
        if fill_ratio > 0.5:
            # White advantage - fill upward from middle
            fill_height = int((fill_ratio - 0.5) * 2 * (bar_height // 2))
            fill_height = max(1, min(fill_height, bar_height // 2))
            fill_rect = QRect(bar_x + 1, mid_y - fill_height, bar_width - 2, fill_height)
            
            # Green gradient for White advantage
            grad = QLinearGradient(bar_x, mid_y, bar_x, mid_y - fill_height)
            grad.setColorAt(0, QColor(0, 200, 0, 200))
            grad.setColorAt(1, QColor(0, 255, 0, 255))
            painter.fillRect(fill_rect, grad)
        elif fill_ratio < 0.5:
            # Black advantage - fill downward from middle
            fill_height = int((0.5 - fill_ratio) * 2 * (bar_height // 2))
            fill_height = max(1, min(fill_height, bar_height // 2))
            fill_rect = QRect(bar_x + 1, mid_y, bar_width - 2, fill_height)
            
            # Red gradient for Black advantage
            grad = QLinearGradient(bar_x, mid_y, bar_x, mid_y + fill_height)
            grad.setColorAt(0, QColor(200, 0, 0, 200))
            grad.setColorAt(1, QColor(255, 0, 0, 255))
            painter.fillRect(fill_rect, grad)
        else:
            # Exactly equal - thin line at middle
            painter.setPen(QPen(QColor(255, 255, 255, 100), 2))
            painter.drawLine(bar_x, mid_y, bar_x + bar_width, mid_y)
        
        # Center line
        painter.setPen(QPen(QColor(100, 100, 120, 150), 1))
        painter.drawLine(bar_x, mid_y, bar_x + bar_width, mid_y)
        
        # Score text
        if eval_data.score_mate is not None:
            score_text = f"M{abs(eval_data.score_mate)}"
            color = QColor(0, 255, 0) if eval_data.score_mate > 0 else QColor(255, 0, 0)
        elif eval_data.score_cp is not None:
            score_text = f"{eval_data.score_cp / 100:+.2f}"
            if eval_data.score_cp > 50:
                color = QColor(0, 255, 0)
            elif eval_data.score_cp < -50:
                color = QColor(255, 0, 0)
            else:
                color = QColor(255, 255, 0)
        else:
            score_text = "="
            color = QColor(255, 255, 255)
        
        font = QFont("Segoe UI", 10, QFont.Weight.Bold)
        painter.setFont(font)
        painter.setPen(QPen(color, 1))
        
        text_rect = QRect(bar_x - 2, bar_y, bar_width + 4, bar_height)
        painter.drawText(text_rect, Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop, score_text)
        
        # Side labels
        small_font = QFont("Segoe UI", 7)
        painter.setFont(small_font)
        painter.setPen(QPen(QColor(200, 200, 200, 150)))
        painter.drawText(QRect(bar_x - 2, bar_y + 2, bar_width + 4, 20), 
                        Qt.AlignmentFlag.AlignHCenter, "W")
        painter.drawText(QRect(bar_x - 2, bar_y + bar_height - 22, bar_width + 4, 20), 
                        Qt.AlignmentFlag.AlignHCenter, "B")


class OverlayManager(QObject):
    """Manages the overlay window and control panel."""
    
    def __init__(self, config: Dict):
        super().__init__()
        self.config = config
        self.board_overlay: Optional[BoardOverlay] = None
        self.control_panel: Optional[ControlPanel] = None
        self.board_rect = QRect(
            config["board_region"]["left"],
            config["board_region"]["top"],
            config["board_region"]["width"],
            config["board_region"]["height"]
        )
        self.orientation = config.get("orientation", "white_bottom")
        self.show_eval = config.get("show_evaluation_bar", True)
        self.show_arrows = config.get("show_arrows", True)
        self.arrow_colors = config.get("arrow_colors", {
            "best": [0, 255, 0, 255],
            "second": [0, 100, 255, 180],
            "third": [255, 200, 0, 180]
        })
        
        self._create_overlay()
        self._create_control_panel()
    
    def _create_overlay(self):
        """Create the board overlay."""
        self.board_overlay = BoardOverlay(self.board_rect)
        self.board_overlay.set_orientation(self.orientation)
        self.board_overlay.set_show_eval(self.show_eval)
        self.board_overlay.set_show_arrows(self.show_arrows)
        self.board_overlay.show()
    
    def _create_control_panel(self):
        """Create the floating control panel."""
        self.control_panel = ControlPanel()
        
        # Position panel to the right of the board
        panel_x = self.board_rect.right() + 10
        panel_y = self.board_rect.top()
        self.control_panel.move(panel_x, panel_y)
        self.control_panel.show()
        
        # Connect signals
        self.control_panel.recalibrate_requested.connect(self._on_recalibrate)
        self.control_panel.flip_board_requested.connect(self._on_flip_board)
        self.control_panel.pause_resume_requested.connect(self._on_pause_resume)
        self.control_panel.depth_changed.connect(self._on_depth_changed)
        self.control_panel.multipv_changed.connect(self._on_multipv_changed)
        self.control_panel.quit_requested.connect(self._on_quit)
        self.control_panel.show_eval_changed.connect(self._on_show_eval_changed)
        self.control_panel.show_arrows_changed.connect(self._on_show_arrows_changed)
    
    def _on_recalibrate(self):
        pass  # Handled by main
    
    def _on_flip_board(self):
        pass  # Handled by main
    
    def _on_pause_resume(self):
        pass  # Handled by main
    
    def _on_depth_changed(self, depth: int):
        pass  # Handled by main
    
    def _on_multipv_changed(self, multipv: int):
        pass  # Handled by main
    
    def _on_quit(self):
        pass  # Handled by main
    
    def _on_show_eval_changed(self, show: bool):
        self.show_eval = show
        if self.board_overlay:
            self.board_overlay.set_show_eval(show)
        self.config["show_evaluation_bar"] = show
    
    def _on_show_arrows_changed(self, show: bool):
        self.show_arrows = show
        if self.board_overlay:
            self.board_overlay.set_show_arrows(show)
        self.config["show_arrows"] = show
    
    def update_board_region(self, region: Dict):
        """Update board region and overlay geometry."""
        self.board_rect = QRect(region["left"], region["top"], region["width"], region["height"])
        if self.board_overlay:
            self.board_overlay.update_board_rect(self.board_rect)
        if self.control_panel:
            panel_x = self.board_rect.right() + 10
            panel_y = self.board_rect.top()
            self.control_panel.move(panel_x, panel_y)
    
    def set_orientation(self, orientation: str):
        """Set board orientation."""
        self.orientation = orientation
        if self.board_overlay:
            self.board_overlay.set_orientation(orientation)
        self.config["orientation"] = orientation
    
    def update_analysis(self, result, vision_analyzer):
        """Update overlay with new analysis result."""
        if not self.board_overlay or not result:
            return
        
        # Clear previous arrows
        arrows = []
        
        if self.show_arrows and result.multipv:
            # Get square coordinates from vision analyzer
            for i, mpv in enumerate(result.multipv[:3]):
                if not mpv.get("pv"):
                    continue
                
                move = mpv["pv"][0]
                from_sq = move.from_square
                to_sq = move.to_square
                
                # Convert to screen coordinates
                from_coords = vision_analyzer.board_to_screen_coords(from_sq)
                to_coords = vision_analyzer.board_to_screen_coords(to_sq)
                
                # Get color for this rank
                if i == 0:
                    color = QColor(*self.arrow_colors["best"])
                    width = 6
                    label = "Best"
                elif i == 1:
                    color = QColor(*self.arrow_colors["second"])
                    width = 4
                    label = "2nd"
                else:
                    color = QColor(*self.arrow_colors["third"])
                    width = 3
                    label = "3rd"
                
                arrows.append(ArrowData(
                    from_square=from_coords,
                    to_square=to_coords,
                    color=color,
                    width=width,
                    label=label
                ))
        
        self.board_overlay.set_arrows(arrows)
        
        # Update evaluation bar
        if self.show_eval:
            eval_data = EvaluationData(
                score_cp=result.score_cp,
                score_mate=result.score_mate
            )
            self.board_overlay.set_evaluation(eval_data)
    
    def set_status(self, text: str):
        """Update control panel status."""
        if self.control_panel:
            self.control_panel.set_status(text)
    
    def set_paused(self, paused: bool):
        """Update pause button state."""
        if self.control_panel:
            self.control_panel.set_paused(paused)
    
    def close(self):
        """Close all overlay windows."""
        if self.board_overlay:
            self.board_overlay.close()
            self.board_overlay = None
        if self.control_panel:
            self.control_panel.close()
            self.control_panel = None


def test_overlay():
    """Test function for overlay module."""
    app = QApplication.instance() or QApplication(sys.argv)
    
    # Test board rect
    board_rect = QRect(100, 100, 640, 640)
    
    config = {
        "board_region": {"left": 100, "top": 100, "width": 640, "height": 640},
        "orientation": "white_bottom",
        "show_evaluation_bar": True,
        "show_arrows": True,
        "arrow_colors": {
            "best": [0, 255, 0, 255],
            "second": [0, 100, 255, 180],
            "third": [255, 200, 0, 180]
        }
    }
    
    manager = OverlayManager(config)
    
    # Test with some dummy arrows
    from_sq = (200, 600)  # e2
    to_sq = (200, 400)    # e4
    
    arrows = [
        ArrowData(from_sq, to_sq, QColor(0, 255, 0, 255), 6, "Best"),
        ArrowData((264, 600), (264, 400), QColor(0, 100, 255, 180), 4, "2nd"),
        ArrowData((328, 600), (328, 400), QColor(255, 200, 0, 180), 3, "3rd"),
    ]
    
    manager.board_overlay.set_arrows(arrows)
    manager.board_overlay.set_evaluation(EvaluationData(score_cp=150))
    
    # Auto quit after 5 seconds
    QTimer.singleShot(5000, app.quit)
    
    app.exec()
    manager.close()


if __name__ == "__main__":
    test_overlay()