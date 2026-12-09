/* ==========================================================================
   Cutline Studio — media services
   --------------------------------------------------------------------------
   These functions talk to the real render services:
   generateAIVideo()     - Node backend (:8787): Gemini script, Hugging Face
                           text-to-video footage, TTS narration, ffmpeg stitch.
   transcribeAndCaption() - editor API (:8000): faster-whisper runs on a real
                           audio file and returns word-timed caption rows.
   exportTimeline()      - editor API (:8000): FFmpeg renders the timeline to
                           a real MP4.
   Every function returns a Promise and reports progress through onProgress.
   Failures are surfaced - no mock footage, captions or renders.
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // The Python editor API (FFmpeg + faster-whisper + EdgeTTS).
  const ADAPTER_URL = (
    window.CUTLINE_ADAPTER_URL || "http://localhost:8000"
  ).replace(/\/$/, "");

  /** POST JSON to the editor API and surface its error message. */
  async function adapterPost(path, body) {
    let response;
    try {
      response = await fetch(`${ADAPTER_URL}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    } catch (error) {
      throw new Error(
        `Cannot reach the editor API at ${ADAPTER_URL}. ` +
          `Start it with .\\scripts\\start_studio.ps1 (${error.message})`
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.detail || data.error;
      const message = typeof detail === "string"
        ? detail
        : detail
          ? JSON.stringify(detail)
          : `Request failed (${response.status})`;
      throw new Error(message);
    }
    return data;
  }

  /** The longest word in a line - used for the karaoke emphasis highlight. */
  function emphasisWord(text) {
    const words = String(text || "")
      .split(/\s+/)
      .map((word) => word.replace(/[^\w']/g, ""))
      .filter((word) => word.length >= 6);
    return words.sort((a, b) => b.length - a.length)[0] || null;
  }

  /** Convert this app's timeline into the shape the renderer expects. */
  function buildExportPayload(project, options) {
    const meta = project.project || project;
    const clips = (project.clips || []).map((clip) => ({
      id: clip.id,
      mediaId: clip.mediaId,
      name: clip.name,
      src: clip.src || clip.videoUrl || null,
      start: Number(clip.start) || 0,
      duration: Number(clip.duration) || 1,
      trimStart: Number(clip.trimStart) || 0,
      sourceDuration: Number(clip.sourceDuration) || Number(clip.duration) || 1,
      speed: Number(clip.speed) || 1,
      filter: String(clip.filter || "none").toLowerCase(),
      transition: clip.transition || "none",
      // The renderer expects 0-100; this app stores 0-1.
      volume: Math.round(Math.max(0, Math.min(1, Number(clip.volume ?? 1))) * 100)
    }));

    const allCaptions = project.captions || [];
    const captions = project.captionsEnabled
      ? allCaptions
          .filter((caption) => caption.kind !== "title" && caption.text)
          .map((caption) => ({
            text: caption.text,
            start: Number(caption.start) || 0,
            end: Number(caption.end) || 1,
            size: 64,
            color: caption.color || "#ffffff",
            y: caption.y ?? 82,
            style: caption.animation || "pop"
          }))
      : [];

    // Title cards are rendered as centred overlays, not as captions.
    const texts = allCaptions
      .filter((caption) => caption.kind === "title" && caption.text)
      .map((caption) => ({
        text: caption.text,
        start: Number(caption.start) || 0,
        duration: Math.max(0.4, (Number(caption.end) || 3) - (Number(caption.start) || 0)),
        size: 72,
        y: 22
      }));

    const audio = (project.audio || [])
      .filter((track) => track.src || track.audioUrl)
      .map((track) => ({
        id: track.id,
        name: track.name,
        src: track.src || track.audioUrl,
        start: Number(track.start) || 0,
        duration: Number(track.duration) || 5,
        volume: Math.round(Math.max(0, Math.min(1, Number(track.volume ?? 1))) * 100)
      }));

    const media = (project.media || [])
      .filter((item) => item && item.src)
      .map((item) => ({ id: item.id, name: item.name, src: item.src, duration: item.duration }));

    return {
      project: {
        title: meta.title || "Untitled",
        aspect: meta.aspect || "9:16",
        fps: Number(options?.fps) || 30,
        captionsEnabled: project.captionsEnabled !== false,
        captionStyle: meta.captionStyle || "default"
      },
      clips,
      captions,
      texts,
      audio,
      media
    };
  }

  const services = {
    /**
     * Free AI pipeline: Gemini writes the Roblox story, then a public Hugging
     * Face Gradio Space renders Scene 1. The backend returns the final MP4 and
     * story text in one response.
     */
    async generateAIVideo({ prompt, styleId, duration, aspect }, onProgress) {
      const apiBase =
        window.CUTLINE_API_BASE ||
        (window.location.protocol === "file:" ? "http://localhost:8787" : "");

      // Progress ticker for the real request below (the backend reports the
      // actual render stages in its log).
      let progressHint = 5;
      const segmentNote =
        duration > 15
          ? `Narration + ${Math.ceil(duration / 8)} synced scenes`
          : "Gemini is drafting the 3-scene script";
      onProgress?.({
        progress: progressHint,
        stage: "Writing Roblox story & rendering video...",
        detail: segmentNote
      });
      const progressTimer = setInterval(() => {
        progressHint = Math.min(92, progressHint + 3);
        onProgress?.({
          progress: progressHint,
          stage: "Writing Roblox story & rendering video...",
          detail: progressHint < 30 ? segmentNote : "Generating narration, visuals and captions"
        });
      }, 1600);

      let response;
      try {
        response = await fetch(`${apiBase}/api/generate-video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            styleId,
            aspectRatio: aspect,
            duration
          })
        });
      } catch (error) {
        clearInterval(progressTimer);
        throw new Error(
          `Cannot reach the Cutline backend at ${apiBase || "this site"}. Start it with: npm start`
        );
      }

      const data = await response.json().catch(() => ({}));
      clearInterval(progressTimer);

      if (!response.ok) {
        throw new Error(data.error || `Generation failed (${response.status})`);
      }

      onProgress?.({
        progress: 100,
        stage: "Complete",
        detail: "Story and video are ready"
      });

      const asset = C.createGeneratedAsset({
        prompt,
        styleId,
        duration,
        aspect,
        result: {
          src: data.video_url,
          videoUrl: data.video_url,
          remoteVideoUrl: data.video_url,
          requestId: data.requestId,
          storyTitle: data.story_title,
          narrationScript: data.narration_script,
          videoPrompt: data.video_prompt,
          captions: data.captions,
          segments: data.segments,
          audioUrl: data.audio_url,
          audioDuration: data.audio_duration,
          totalDuration: data.audio_duration || duration
        }
      });

      asset.story = {
        story_title: data.story_title,
        narration_script: data.narration_script,
        video_prompt: data.video_prompt,
        video_url: data.video_url,
        audio_url: data.audio_url,
        captions: data.captions || [],
        segments: data.segments || [],
        space: data.space,
        requestId: data.requestId
      };
      return asset;
    },

    /**
     * Real speech-to-text. faster-whisper (in the editor API) transcribes the
     * supplied audio file and returns word-timed caption rows. Nothing is
     * estimated from the script text - if the transcription fails the error
     * is surfaced.
     */
    async transcribeAndCaption({ script, audioUrl, availableDuration } = {}, onProgress) {
      if (!audioUrl) {
        throw new Error(
          "There is no audio to transcribe. Generate an AI clip or add a voice track first."
        );
      }

      onProgress?.({
        progress: 8,
        stage: "Reading speech track",
        detail: "Fetching audio"
      });
      onProgress?.({
        progress: 25,
        stage: "Transcribing",
        detail: "faster-whisper - word level timings"
      });

      const data = await adapterPost("/api/transcribe", {
        audio_url: audioUrl,
        duration: Number(availableDuration) || 0
      });

      onProgress?.({
        progress: 86,
        stage: "Styling captions",
        detail: "Applying active preset"
      });

      const captions = (data.captions || [])
        .map((caption, index) => ({
          id: C.uid("cap"),
          start: Number(caption.start) || 0,
          end: Number(caption.end) || 1,
          text: String(caption.text || "").trim(),
          kind: "caption",
          animation: index % 3 === 2 ? "slide" : "pop",
          emphasis: emphasisWord(caption.text)
        }))
        .filter((caption) => caption.text);

      if (!captions.length) {
        throw new Error("No speech was detected in that audio track.");
      }

      onProgress?.({
        progress: 100,
        stage: "Complete",
        detail: `${captions.length} captions timed`
      });
      return captions;
    },

    /**
     * Heuristic highlight markers for the timeline UI. This does not analyse
     * the footage and it does not create any media - it only places markers.
     */
    async detectScenes(clip, mode = "scenes") {
      await wait(820);
      const start = clip.start;
      const duration = clip.duration;
      if (mode === "highlights") {
        return [
          { id: C.uid("hl"), at: start, end: start + Math.min(2.4, duration * 0.32), label: "Hook", score: 96 },
          { id: C.uid("hl"), at: start + duration * 0.34, end: start + duration * 0.62, label: "Payoff", score: 89 },
          { id: C.uid("hl"), at: start + duration * 0.67, end: start + duration, label: "Loop", score: 82 }
        ];
      }
      return [
        { id: C.uid("sc"), at: start + duration * 0.27, label: "Scene 01 → 02", score: 91 },
        { id: C.uid("sc"), at: start + duration * 0.58, label: "Scene 02 → 03", score: 87 },
        { id: C.uid("sc"), at: start + duration * 0.79, label: "Scene 03 → 04", score: 79 }
      ];
    },

    /**
     * Real render. The editor API runs FFmpeg over the timeline (real media
     * files, burned captions, mixed audio) and returns the finished MP4.
     */
    async exportTimeline(project, options, onProgress) {
      const payload = buildExportPayload(project, options);

      onProgress?.({
        progress: 10,
        stage: "Preparing timeline",
        detail: `${payload.clips.length} clips - ${payload.captions.length} captions`
      });
      onProgress?.({
        progress: 35,
        stage: "Rendering scenes",
        detail: `${options?.resolution || "1080p"} - ${options?.fps || 30}fps`
      });
      onProgress?.({
        progress: 60,
        stage: "Burning captions",
        detail: `${payload.project.captionStyle} preset`
      });

      const data = await adapterPost("/api/export", { project: payload });

      if (!data.video_url) {
        throw new Error("The renderer did not return a video file.");
      }

      onProgress?.({ progress: 100, stage: "Complete", detail: "Master ready" });

      const fileName = `${(project.project?.title || project.title || "cutline-project")
        .replace(/[^\w-]+/g, "-")
        .toLowerCase()}-${options?.resolution || "1080p"}.mp4`;

      return {
        ok: true,
        video_url: data.video_url,
        fileName,
        renderId: String(data.video_url).split("/").pop().replace(/\.mp4$/i, ""),
        format: "MP4",
        resolution: options?.resolution || "1080p",
        fps: options?.fps || 30
      };
    },

    /** Rough file-size estimate for the export dialog. */
    estimateExportSize(project, options) {
      const megapixels = options.resolution === "4K" ? 8.3 : 2.07;
      const bitrate = megapixels * (options.fps === 60 ? 1.55 : 1.1); // Mbps, demo heuristic
      const seconds = Math.max(1, project.duration || 24);
      return Math.max(4, Math.round((bitrate * seconds) / 8));
    }
  };

  C.services = services;
})();
