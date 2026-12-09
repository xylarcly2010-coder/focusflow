/* ==========================================================================
   Cutline Studio — scene presets and the sample project data
   Everything here is local and deterministic; no stock-media URLs to break.
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const SCENES = {
    city: {
      name: "Neon City",
      palette: {
        bg: "#05060e", deep: "#0c0a22", mid: "#2a176b", accent: "#8b5cf6",
        hot: "#22d3ee", warm: "#f472b6", light: "#eef2ff"
      }
    },
    dunes: {
      name: "Golden Dunes",
      palette: {
        bg: "#160a15", deep: "#2c1224", mid: "#7c2d12", accent: "#f97316",
        hot: "#fbbf24", warm: "#fb7185", light: "#fff7ed"
      }
    },
    orbit: {
      name: "Deep Orbit",
      palette: {
        bg: "#02040d", deep: "#06112d", mid: "#172554", accent: "#38bdf8",
        hot: "#a78bfa", warm: "#f0abfc", light: "#e0f2fe"
      }
    },
    ocean: {
      name: "Tidal Memory",
      palette: {
        bg: "#020a10", deep: "#042b37", mid: "#0e7490", accent: "#22d3ee",
        hot: "#67e8f9", warm: "#f0abfc", light: "#ecfeff"
      }
    },
    forest: {
      name: "Moss & Light",
      palette: {
        bg: "#030e0b", deep: "#052e26", mid: "#065f46", accent: "#34d399",
        hot: "#a3e635", warm: "#fbbf24", light: "#ecfdf5"
      }
    },
    studio: {
      name: "Chrome Study",
      palette: {
        bg: "#07070b", deep: "#101018", mid: "#27272a", accent: "#a78bfa",
        hot: "#22d3ee", warm: "#fb7185", light: "#fafafa"
      }
    },
    portrait: {
      name: "Creator Portrait",
      palette: {
        bg: "#09060f", deep: "#1a0f24", mid: "#3b1d4a", accent: "#c084fc",
        hot: "#67e8f9", warm: "#fb7185", light: "#fdf4ff"
      }
    },
    anime: {
      name: "Sakura Sky",
      palette: {
        bg: "#090e24", deep: "#1e1b4b", mid: "#7e22ce", accent: "#f472b6",
        hot: "#67e8f9", warm: "#fbbf24", light: "#fdf2f8"
      }
    }
  };

  const STYLE_PRESETS = [
    {
      id: "cinematic",
      name: "Cinematic",
      description: "Anamorphic glow",
      scene: "city",
      badge: "35mm"
    },
    {
      id: "anime",
      name: "Anime",
      description: "Painted skies",
      scene: "anime",
      badge: "2.5D"
    },
    {
      id: "3d",
      name: "3D Render",
      description: "Chrome & light",
      scene: "studio",
      badge: "Octane"
    },
    {
      id: "documentary",
      name: "Documentary",
      description: "Natural texture",
      scene: "forest",
      badge: "A24"
    },
    {
      id: "ugc",
      name: "UGC / Talking Head",
      description: "Creator-native",
      scene: "portrait",
      badge: "UGC"
    }
  ];

  const CAPTION_STYLES = [
    {
      id: "hormozi",
      name: "Bold Hormozi",
      description: "Heavy, punchy, high-contrast",
      sample: "THIS CHANGES EVERYTHING"
    },
    {
      id: "minimal",
      name: "Minimal Clean",
      description: "Quiet, editorial, legible",
      sample: "A calmer way to tell the story."
    },
    {
      id: "karaoke",
      name: "Karaoke Highlight",
      description: "Word-by-word emphasis",
      sample: "Every word lands on beat."
    },
    {
      id: "neon",
      name: "Neon Box",
      description: "Electric cyan glow",
      sample: "CREATE AT LIGHT SPEED"
    }
  ];

  const TEXT_PRESETS = [
    { id: "hook", name: "Bold Hook", text: "WAIT FOR IT…", style: "title-bold" },
    { id: "lower", name: "Lower Third", text: "Maya Chen · Creator", style: "title-lower" },
    { id: "minimal", name: "Minimal Title", text: "a short film", style: "title-minimal" },
    { id: "location", name: "Location Tag", text: "TOKYO, JP · 2:14 AM", style: "title-mono" }
  ];

  const TRANSITIONS = [
    { id: "fade", name: "Fade", icon: "◐" },
    { id: "whip", name: "Whip Pan", icon: "»" },
    { id: "glitch", name: "Glitch", icon: "▦" },
    { id: "zoom", name: "Zoom Blur", icon: "◎" }
  ];

  const FILTERS = [
    { id: "none", name: "Original" },
    { id: "cinematic", name: "Cinema" },
    { id: "warm", name: "Golden" },
    { id: "mono", name: "Mono" },
    { id: "neon", name: "Neon" },
    { id: "vhs", name: "VHS" }
  ];

  const MEDIA = [
    {
      id: "med-neon", name: "Neon Tokyo", type: "AI", scene: "city",
      duration: 9.0, aspect: "9:16", prompt: "Rain-slick Tokyo alley, violet neon reflections",
      createdAt: "2 min ago"
    },
    {
      id: "med-dunes", name: "Golden Dunes", type: "Stock", scene: "dunes",
      duration: 8.0, aspect: "16:9", prompt: "Warm desert dunes at golden hour",
      createdAt: "Library"
    },
    {
      id: "med-orbit", name: "Orbit Bloom", type: "AI", scene: "orbit",
      duration: 10.0, aspect: "9:16", prompt: "Slow orbit around a luminous exoplanet",
      createdAt: "5 min ago"
    },
    {
      id: "med-ocean", name: "Tidal Memory", type: "Stock", scene: "ocean",
      duration: 7.4, aspect: "16:9", prompt: "Moonlit ocean waves, long lens",
      createdAt: "Library"
    },
    {
      id: "med-forest", name: "Moss & Light", type: "Stock", scene: "forest",
      duration: 6.2, aspect: "16:9", prompt: "Sunlight through a misty forest",
      createdAt: "Library"
    },
    {
      id: "med-studio", name: "Chrome Study", type: "Stock", scene: "studio",
      duration: 5.6, aspect: "1:1", prompt: "Chrome spheres in a dark studio",
      createdAt: "Library"
    },
    {
      id: "med-portrait", name: "Creator Portrait", type: "Stock", scene: "portrait",
      duration: 8.4, aspect: "9:16", prompt: "Creator speaking to camera, soft bokeh",
      createdAt: "Library"
    },
    {
      id: "med-anime", name: "Sakura Sky", type: "AI", scene: "anime",
      duration: 6.8, aspect: "9:16", prompt: "Anime clouds and petals over a sleeping city",
      createdAt: "12 min ago"
    }
  ];

  const AUDIO_LIBRARY = [
    {
      id: "aud-midnight", name: "Midnight Drive", type: "Audio", mood: "Lo-fi",
      duration: 22.4, bpm: 84, color: "#22d3ee"
    },
    {
      id: "aud-soft", name: "Soft Focus", type: "Audio", mood: "Ambient",
      duration: 18.0, bpm: 72, color: "#a78bfa"
    },
    {
      id: "aud-pulse", name: "Pulse Check", type: "Audio", mood: "Electronic",
      duration: 14.0, bpm: 112, color: "#f472b6"
    }
  ];

  function scenePalette(scene) {
    return { ...((SCENES[scene] || SCENES.city).palette) };
  }

  function mediaToClip(media, start = 0) {
    const duration = media.duration || 6;
    return {
      id: C.uid("clip"),
      mediaId: media.id,
      name: media.name,
      scene: media.scene || "city",
      palette: media.palette || scenePalette(media.scene),
      start,
      startTime: start,
      duration,
      sourceDuration: media.duration || duration,
      trimStart: 0,
      trimEnd: duration,
      speed: 1,
      volume: 0.8,
      filter: "none",
      animation: "fade",
      transition: "fade",
      generated: media.type === "AI",
      src: media.src || media.videoUrl || null,
      videoUrl: media.videoUrl || media.src || null,
      remoteVideoUrl: media.remoteVideoUrl || null,
      requestId: media.requestId || null,
      storyTitle: media.storyTitle || null,
      narrationScript: media.narrationScript || null,
      videoPrompt: media.videoPrompt || null,
      audioUrl: media.audioUrl || null,
      audioDuration: media.audioDuration || null,
      captions: media.captions || [],
      segments: media.segments || [],
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
    };
  }

  function createSampleProject() {
    const neon = MEDIA.find((m) => m.id === "med-neon");
    const dunes = MEDIA.find((m) => m.id === "med-dunes");
    const orbit = MEDIA.find((m) => m.id === "med-orbit");

    return {
      title: "Neon Nights — Creator Cut",
      aspect: "9:16",
      resolution: "1080p",
      fps: 30,
      duration: 24,
      createdAt: Date.now(),
      media: MEDIA.map((item) => ({ ...item, palette: scenePalette(item.scene) })),
      clips: [
        {
          id: "clip-neon",
          mediaId: neon.id,
          name: "Neon Tokyo",
          scene: "city",
          palette: scenePalette("city"),
          start: 0,
          duration: 7.2,
          sourceDuration: 9.0,
          trimStart: 0,
          trimEnd: 7.2,
          speed: 1,
          volume: 0.8,
          filter: "cinematic",
          animation: "fade",
          transition: "fade",
          generated: true,
          src: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_10MB.mp4",
          videoUrl: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_10MB.mp4",
          transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
        },
        {
          id: "clip-dunes",
          mediaId: dunes.id,
          name: "Golden Dunes",
          scene: "dunes",
          palette: scenePalette("dunes"),
          start: 7.2,
          duration: 6.8,
          sourceDuration: 8.0,
          trimStart: 0.4,
          trimEnd: 7.2,
          speed: 1,
          volume: 0.65,
          filter: "warm",
          animation: "slide",
          transition: "whip",
          generated: false,
          transform: { x: 0, y: 0, scale: 1.02, rotation: 0, opacity: 1 }
        },
        {
          id: "clip-orbit",
          mediaId: orbit.id,
          name: "Orbit Bloom",
          scene: "orbit",
          palette: scenePalette("orbit"),
          start: 14.0,
          duration: 8.4,
          sourceDuration: 10.0,
          trimStart: 0.2,
          trimEnd: 8.6,
          speed: 1,
          volume: 0.75,
          filter: "neon",
          animation: "zoom",
          transition: "glitch",
          generated: true,
          src: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_10MB.mp4",
          videoUrl: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_10MB.mp4",
          transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
        }
      ],
      captions: [
        { id: "cap-1", start: 0.8, end: 2.9, text: "The city wakes up before the sun.", kind: "caption", animation: "pop", emphasis: "sun" },
        { id: "cap-2", start: 3.2, end: 5.4, text: "Every frame is a chance to tell a story.", kind: "caption", animation: "pop", emphasis: "story" },
        { id: "cap-3", start: 5.7, end: 7.1, text: "I built this in minutes, not hours.", kind: "caption", animation: "pop", emphasis: "minutes" },
        { id: "cap-4", start: 7.8, end: 10.3, text: "No crew. No timeline chaos.", kind: "caption", animation: "slide", emphasis: "chaos" },
        { id: "cap-5", start: 10.7, end: 13.4, text: "Just an idea and one prompt.", kind: "caption", animation: "pop", emphasis: "one" },
        { id: "cap-6", start: 14.3, end: 16.8, text: "This is creating at the speed of thought.", kind: "caption", animation: "pop", emphasis: "thought" },
        { id: "cap-7", start: 17.1, end: 19.7, text: "Press play. Make it yours.", kind: "caption", animation: "slide", emphasis: "yours" },
        { id: "cap-8", start: 20.1, end: 22.1, text: "Your next viral moment starts here.", kind: "caption", animation: "pop", emphasis: "viral" }
      ],
      audio: [
        {
          id: "audio-midnight", name: "Midnight Drive", mood: "Lo-fi",
          start: 0, duration: 22.4, volume: 0.55, bpm: 84,
          color: "#22d3ee", seed: 7
        }
      ],
      captionStyle: "hormozi",
      captionsEnabled: true,
      script:
        "The city wakes up before the sun. Every frame is a chance to tell a story. I built this in minutes, not hours. No crew, no timeline chaos. Just an idea and one prompt. This is creating at the speed of thought. Press play, make it yours. Your next viral moment starts here."
    };
  }

  function createGeneratedAsset({ prompt, styleId, duration, aspect, result = {} }) {
    const preset = STYLE_PRESETS.find((item) => item.id === styleId) || STYLE_PRESETS[0];
    const cleanPrompt = (prompt || "").trim().replace(/[^\w\s'-]/g, "");
    const words = cleanPrompt.split(/\s+/).filter(Boolean).slice(0, 3);
    const title = words.length
      ? words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ")
      : `${preset.name} Clip`;
    const finalDuration = result.totalDuration || result.audioDuration || duration;
    const media = {
      id: C.uid("med"),
      name: title,
      type: "AI",
      scene: preset.scene,
      palette: scenePalette(preset.scene),
      duration: finalDuration,
      aspect,
      prompt,
      style: styleId,
      src: result.videoUrl || result.video_url || null,
      videoUrl: result.videoUrl || result.video_url || null,
      remoteVideoUrl: result.remoteVideoUrl || result.video_url || null,
      requestId: result.requestId || null,
      storyTitle: result.storyTitle || null,
      narrationScript: result.narrationScript || null,
      videoPrompt: result.videoPrompt || null,
      audioUrl: result.audioUrl || null,
      audioDuration: result.audioDuration || null,
      captions: result.captions || [],
      segments: result.segments || [],
      createdAt: "Just now"
    };
    const clip = mediaToClip(media);
    clip.generated = true;
    clip.animation = styleId === "ugc" ? "slide" : "fade";
    clip.filter = styleId === "cinematic" ? "cinematic" : styleId === "anime" ? "warm" : "none";
    return { media, clip };
  }

  C.SCENES = SCENES;
  C.STYLE_PRESETS = STYLE_PRESETS;
  C.CAPTION_STYLES = CAPTION_STYLES;
  C.TEXT_PRESETS = TEXT_PRESETS;
  C.TRANSITIONS = TRANSITIONS;
  C.FILTERS = FILTERS;
  C.MEDIA = MEDIA;
  C.AUDIO_LIBRARY = AUDIO_LIBRARY;
  C.scenePalette = scenePalette;
  C.mediaToClip = mediaToClip;
  C.createSampleProject = createSampleProject;
  C.createGeneratedAsset = createGeneratedAsset;
})();
