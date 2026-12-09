/* ==========================================================================
   Free AI Roblox Story Agent — Google Gemini Free Tier
   --------------------------------------------------------------------------
   Turns a raw idea into a structured story plus one video prompt per scene.
   Longer durations produce more scenes so the final edit never runs out of
   footage. Requires GEMINI_API_KEY in .env.
   ========================================================================== */

const { GoogleGenerativeAI } = require("@google/generative-ai");

const API_KEY = process.env.GEMINI_API_KEY || "";
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

const SYSTEM_INSTRUCTION = `You are the "Roblox Story & Video Director" for a short-form video studio.

Convert the user's raw idea into ONE JSON object with these keys:
- story_title: short, catchy, clickable title.
- narration_script: an entertaining Roblox story script with exactly N scenes, where N is given in the user request. Label each scene "Scene 1", "Scene 2", etc. Keep the whole script under 40 words per scene. Use plain spoken narration, no camera directions.
- video_prompt: ONE vivid text-to-video prompt describing ONLY Scene 1 in a 3D blocky sandbox game aesthetic. Mention R6/R15 blocky avatars, cylindrical yellow head, rectangular limbs, smooth plastic surfaces, studded baseplate textures, bright daytime skybox or neon indoor lighting, and a third-person gameplay camera. Include one clear subject action and one deliberate camera move. Avoid vague words like cinematic, stunning, amazing, photorealistic, masterpiece, high quality.
- video_prompts: an array of N strings, one per scene. Each string must be a standalone text-to-video prompt using the exact same blocky Roblox aesthetic, same characters and lighting, with one clear subject action and one deliberate camera move. Scene 1 must match video_prompt.
- caption_segments: an array of N strings, one per scene. Each string is the exact spoken narration for that scene, with no "Scene X:" label. These are used for text-to-speech and caption timing.

Return JSON only. No markdown fences, no commentary.`;

function assertKey() {
  if (!API_KEY || /your_gemini_api_key_here/i.test(API_KEY)) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your free key from https://aistudio.google.com/app/apikey to .env."
    );
  }
}

function parseJson(text) {
  let cleaned = String(text || "").trim();
  cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) cleaned = cleaned.slice(start, end + 1);
  return JSON.parse(cleaned);
}

async function generateRobloxStory(userPrompt, duration = 15, sceneCount = 3) {
  assertKey();
  const scenes = Math.max(1, Math.min(40, Number(sceneCount) || 3));
  const genAI = new GoogleGenerativeAI(API_KEY);
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: SYSTEM_INSTRUCTION,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.9,
      maxOutputTokens: 4096
    }
  });

  const result = await model.generateContent(
    `User idea: ${userPrompt}\nRequested video duration: ${duration} seconds.\nNumber of scenes: ${scenes}.\n\nReturn the required JSON object now.`
  );

  const data = parseJson(result.response.text());
  const story_title = String(data.story_title || "Roblox Story").slice(0, 120);
  const narration_script = String(data.narration_script || "").trim() ||
    Array.from({ length: scenes }, (_, index) => `Scene ${index + 1}: The story continues.`).join(" ");
  const video_prompt = String(data.video_prompt || "").trim();

  if (!video_prompt) throw new Error("Gemini did not return a video_prompt. Try rephrasing your idea.");

  const rawPrompts = Array.isArray(data.video_prompts) ? data.video_prompts : [];
  const video_prompts = Array.from({ length: scenes }, (_, index) => {
    const value = String(rawPrompts[index] || "").trim();
    if (value) return value;
    if (index === 0) return video_prompt;
    return `${video_prompt} Scene ${index + 1} continues in the same Roblox world with the same characters, lighting and palette.`;
  });

  const rawCaptions = Array.isArray(data.caption_segments) ? data.caption_segments : [];
  const caption_segments = Array.from({ length: scenes }, (_, index) => {
    const value = String(rawCaptions[index] || "").trim();
    if (value) return value.replace(/^Scene\s*\d+\s*:\s*/i, "");
    const labeled = narration_script.split(/Scene\s+\d+\s*:\s*/i).filter(Boolean)[index];
    return labeled ? labeled.trim().split(/\n/)[0] : `Scene ${index + 1} continues the story.`;
  });

  return { story_title, narration_script, video_prompt, video_prompts, caption_segments };
}

/**
 * Build a story straight from the user's prompt.
 *
 * Used when the Gemini script agent is unavailable (rate limits, model
 * overload). The footage is still rendered for real by the Hugging Face
 * Space - only the script polish is lost - so the caller can continue with a
 * warning instead of failing or substituting a placeholder.
 */
function buildFallbackStory(userPrompt, duration = 15, sceneCount = 3) {
  const prompt = String(userPrompt || "").trim();
  const scenes = Math.max(1, Math.min(40, Number(sceneCount) || 3));
  const title = prompt
    ? prompt.split(/[.,!?\n]/)[0].trim().slice(0, 80)
    : "Untitled clip";

  // Speech runs at roughly 2.4 words per second - keep the fallback narration
  // close to the requested duration instead of narrating the whole prompt.
  const words = prompt.split(/\s+/).filter(Boolean);
  const targetWords = Math.max(4, Math.round(Math.max(3, Number(duration) || 5) * 2.4));
  const shortPrompt = words.slice(0, targetWords).join(" ");
  const narration = shortPrompt || "A new scene is unfolding.";

  const perScene = Math.max(2, Math.ceil(targetWords / scenes));
  const captionSegments = [];
  for (let index = 0; index < words.length && captionSegments.length < scenes; index += perScene) {
    captionSegments.push(words.slice(index, index + perScene).join(" "));
  }
  if (!captionSegments.length) captionSegments.push(narration);

  return {
    story_title: title || "Untitled clip",
    narration_script: narration,
    video_prompt: shortPrompt || "A cinematic short video scene",
    video_prompts: Array.from({ length: captionSegments.length }, (_, index) =>
      index === 0
        ? shortPrompt || "A cinematic short video scene"
        : `${shortPrompt || "A cinematic short video scene"} — continuation shot ${index + 1}, same setting and lighting`
    ),
    caption_segments: captionSegments,
    degraded: true
  };
}

module.exports = { generateRobloxStory, buildFallbackStory, MODEL };
