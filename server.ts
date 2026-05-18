import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

// Increase limit for image uploads/base64
app.use(express.json({ limit: '50mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Helper to extract base64 data and mimeType
function parseBase64(base64: string) {
  const matches = base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) return null;
  return { mimeType: matches[1], data: matches[2] };
}

// --- API Routes ---

// 1. Content Script Generation
app.post("/api/creative/script", async (req, res) => {
  const { prompt, platform, tone, referenceImage } = req.body;
  try {
    const parts: any[] = [{ text: `Write a social media content script for ${platform}. 
      Topic/Prompt: ${prompt}
      Tone: ${tone}
      Include captions, hashtags, and a brief description of the visual.` }];

    if (referenceImage) {
      const parsed = parseBase64(referenceImage);
      if (parsed) {
        parts.unshift({ inlineData: parsed });
        parts[1].text += "\n\nUSE THE ATTACHED IMAGE AS REFERENCE FOR THE SCRIPT CONTEXT.";
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: { parts },
    });
    res.json({ text: response.text });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Image Generation
app.post("/api/creative/image", async (req, res) => {
  const { prompt, aspectRatio = "1:1", referenceImage } = req.body;
  
  // Custom Diffusion Model Integration
  if (process.env.DIFFUSION_API_KEY) {
    try {
      console.log("Using custom DIFFUSION_API_KEY for image generation...");
      
      const formData = new FormData();
      formData.append("prompt", prompt);
      formData.append("aspect_ratio", aspectRatio.replace(":", "-") as any);
      formData.append("output_format", "png");

      const response = await fetch("https://api.stability.ai/v2beta/stable-image/generate/core", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.DIFFUSION_API_KEY}`,
          Accept: "application/json",
        },
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        if (result.image) {
          return res.json({ imageUrl: `data:image/png;base64,${result.image}` });
        }
      } else {
        const errorData = await response.json();
        console.warn("Stability AI failed, falling back to Gemini:", errorData);
      }
    } catch (e) {
      console.error("Diffusion API error, falling back to Gemini:", e);
    }
  }

  // Fallback to Gemini
  try {
    const parts: any[] = [{ text: prompt }];
    if (referenceImage) {
      const parsed = parseBase64(referenceImage);
      if (parsed) {
        parts.unshift({ inlineData: parsed });
        parts[1].text += " (Using the attached image as visual reference/style guide)";
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio as any,
        }
      }
    });

    let imageUrl = "";
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        imageUrl = `data:image/png;base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!imageUrl) throw new Error("No image generated");
    res.json({ imageUrl });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Image Editing
app.post("/api/creative/image/edit", async (req, res) => {
  const { base64Image, prompt } = req.body;
  try {
    // Extract mime type and data
    const matches = base64Image.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) throw new Error("Invalid base64 image");
    
    const mimeType = matches[1];
    const data = matches[2];

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        { inlineData: { data, mimeType } },
        { text: prompt }
      ],
    });

    let imageUrl = "";
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        imageUrl = `data:image/png;base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!imageUrl) throw new Error("No image generated during edit");
    res.json({ imageUrl });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Storyboard Generation
app.post("/api/creative/storyboard", async (req, res) => {
  const { prompt, referenceImage } = req.body;
  try {
    const parts: any[] = [{ text: `Generate a 4-panel storyboard for a creative project based on this prompt: "${prompt}". 
      Return a JSON array of 4 objects, each with 'scene', 'description', and 'visual_prompt'.` }];

    if (referenceImage) {
      const parsed = parseBase64(referenceImage);
      if (parsed) {
        parts.unshift({ inlineData: parsed });
        parts[1].text += "\n\nREFER TO THE ATTACHED IMAGE FOR THE VISUAL STYLE AND CHARACTER DESIGN.";
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              scene: { type: Type.STRING },
              description: { type: Type.STRING },
              visual_prompt: { type: Type.STRING }
            },
            required: ["scene", "description", "visual_prompt"]
          }
        }
      }
    });
    res.json({ storyboard: JSON.parse(response.text || "[]") });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Moodboard Generation
app.post("/api/creative/moodboard", async (req, res) => {
  const { prompt, referenceImage } = req.body;
  try {
    const parts: any[] = [{ text: `Generate a moodboard design concept for: "${prompt}". 
      Return a JSON object with 'color_palette' (array of hex codes), 'typography' (description), 'style_keywords' (array), and 'imagery_description'.` }];

    if (referenceImage) {
      const parsed = parseBase64(referenceImage);
      if (parsed) {
        parts.unshift({ inlineData: parsed });
        parts[1].text += "\n\nEXTRACT THE COLOR PALETTE AND VIBE FROM THE ATTACHED REFERENCE IMAGE.";
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            color_palette: { type: Type.ARRAY, items: { type: Type.STRING } },
            typography: { type: Type.STRING },
            style_keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            imagery_description: { type: Type.STRING }
          },
          required: ["color_palette", "typography", "style_keywords", "imagery_description"]
        }
      }
    });
    res.json({ moodboard: JSON.parse(response.text || "{}") });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Creative Brainstorm Chat
app.post("/api/creative/chat", async (req, res) => {
  const { messages } = req.body;
  try {
    const systemPrompt = "SYSTEM INSTRUCTION: You are a creative strategist and brainstorm partner. Help the user come up with visionary ideas for social media, videos, and branding. Keep your energy high, your ideas bold, and your tone cool and modern. Be concise but impactful.";
    
    const contents = messages.map((m: any) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    }));

    if (contents.length > 0 && contents[0].role === 'user') {
      contents[0].parts[0].text = `${systemPrompt}\n\nUSER:${contents[0].parts[0].text}`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents
    });
    res.json({ text: response.text });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});


// --- Vite Middleware ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
