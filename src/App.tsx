import React, { useState, useRef, useEffect, ChangeEvent, ClipboardEvent } from 'react';
import { 
  PenLine, 
  ImageIcon, 
  Layout, 
  Menu, 
  X, 
  Send, 
  Loader2, 
  Download, 
  Sparkles,
  RefreshCw,
  Palette,
  Layers,
  Edit3,
  GripHorizontal,
  Plus,
  History,
  LogIn,
  LogOut,
  Trash2,
  Mic,
  ImagePlus,
  Paperclip,
  User as UserIcon
} from 'lucide-react';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'motion/react';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp,
  testConnection 
} from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { deleteDoc, doc } from 'firebase/firestore';

type View = 'script' | 'image' | 'boards' | 'chat' | 'connectors' | 'history';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface Connector {
  id: string;
  name: string;
  url: string;
  type: 'mcp' | 'webhook' | 'api';
  createdAt: any;
}

interface StoryboardItem {
  scene: string;
  description: string;
  visual_prompt: string;
}

interface MoodboardData {
  color_palette: string[];
  typography: string;
  style_keywords: string[];
  imagery_description: string;
}

interface SavedCreation {
  id: string;
  type: string;
  prompt: string;
  content: string;
  metadata?: any;
  createdAt: any;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export default function App() {
  const [activeView, setActiveView] = useState<View>('script');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);

  // Script State
  const [scriptPrompt, setScriptPrompt] = useState('');
  const [scriptResponse, setScriptResponse] = useState('');
  const [platform, setPlatform] = useState('Instagram');
  const [tone, setTone] = useState('Professional');

  // Image State
  const [imagePrompt, setImagePrompt] = useState('');
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  
  // Boards State
  const [boardPrompt, setBoardPrompt] = useState('');
  const [boardType, setBoardType] = useState<'storyboard' | 'moodboard'>('storyboard');
  const [storyboard, setStoryboard] = useState<StoryboardItem[]>([]);
  const [moodboard, setMoodboard] = useState<MoodboardData | null>(null);

  // Chat State
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [chatInput, setChatInput] = useState('');

  // History State
  const [historyItems, setHistoryItems] = useState<SavedCreation[]>([]);

  // Connectors State
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [connName, setConnName] = useState('');
  const [connUrl, setConnUrl] = useState('');
  const [connType, setConnType] = useState<'mcp' | 'webhook' | 'api'>('mcp');

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setHistoryItems([]);
      setConnectors([]);
      return;
    }
    
    // Creations listener
    const qCreations = query(
      collection(db, 'creations'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribeCreations = onSnapshot(qCreations, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as SavedCreation[];
      setHistoryItems(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'creations');
    });

    // Connectors listener
    const qConnectors = query(
      collection(db, 'connectors'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribeConnectors = onSnapshot(qConnectors, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Connector[];
      setConnectors(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'connectors');
    });

    return () => {
      unsubscribeCreations();
      unsubscribeConnectors();
    };
  }, [user]);

  function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
      },
      operationType,
      path
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  }

  const saveCreation = async (type: string, prompt: string, content: string, metadata: any = {}) => {
    if (!user) return;
    if (content === undefined || content === null) {
      console.warn('Attempted to save creation with undefined content. Aborting Firestore write.');
      return;
    }
    try {
      await addDoc(collection(db, 'creations'), {
        userId: user.uid,
        type,
        prompt: prompt || 'Untitled',
        content,
        metadata: metadata || {},
        createdAt: serverTimestamp()
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'creations');
    }
  };

  const deleteCreation = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'creations', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `creations/${id}`);
    }
  };

  const handleLogin = async () => {
    if (isAuthLoading) return;
    setIsAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e: any) {
      if (e.code === 'auth/cancelled-popup-request') {
        console.log('Login request silenced as another is pending.');
      } else {
        console.error(e);
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleAddConnector = async () => {
    if (!user || !connName || !connUrl) return;
    setLoading(true);
    try {
      await addDoc(collection(db, 'connectors'), {
        userId: user.uid,
        name: connName,
        url: connUrl,
        type: connType,
        createdAt: serverTimestamp()
      });
      setConnName('');
      setConnUrl('');
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'connectors');
    } finally {
      setLoading(false);
    }
  };

  const deleteConnector = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'connectors', id));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `connectors/${id}`);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);

  const handleGenerateScript = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/creative/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: scriptPrompt, platform, tone, referenceImage })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate script");
      }
      if (!data.text) throw new Error("No script content received from server");
      setScriptResponse(data.text);
      setShowResult(true);
      if (user) {
        await saveCreation('script', scriptPrompt, data.text, { platform, tone });
      }
    } catch (e: any) {
      console.error(e);
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateImage = async () => {
    setLoading(true);
    try {
      window.parent.postMessage({ type: 'SHOW_PAID_MODEL_FLOW' }, '*');

      const res = await fetch('/api/creative/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: imagePrompt, referenceImage })
      });
      
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate image");
      }
      
      if (!data.imageUrl) throw new Error("No image URL received from server");
      setGeneratedImage(data.imageUrl);
      setShowResult(true);
      if (user) {
        await saveCreation('image', imagePrompt, data.imageUrl);
      }
    } catch (e: any) {
      console.error(e);
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEditImage = async () => {
    if (!generatedImage) return;
    setLoading(true);
    try {
      window.parent.postMessage({ type: 'SHOW_PAID_MODEL_FLOW' }, '*');

      const res = await fetch('/api/creative/image/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64Image: generatedImage, prompt: editPrompt })
      });
      
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to edit image");
      }

      if (!data.imageUrl) throw new Error("No edited image URL received from server");
      setGeneratedImage(data.imageUrl);
      setEditPrompt('');
      if (user) {
        await saveCreation('image', `${imagePrompt} (edit: ${editPrompt})`, data.imageUrl);
      }
    } catch (e: any) {
      console.error(e);
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateBoards = async () => {
    setLoading(true);
    try {
      const [storyRes, moodRes] = await Promise.all([
        fetch('/api/creative/storyboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: boardPrompt, referenceImage })
        }),
        fetch('/api/creative/moodboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: boardPrompt, referenceImage })
        })
      ]);
      
      const storyData = await storyRes.json();
      const moodData = await moodRes.json();
      
      if (!storyRes.ok) throw new Error(storyData.error || "Failed to generate storyboard");
      if (!moodRes.ok) throw new Error(moodData.error || "Failed to generate moodboard");
      
      if (!storyData.storyboard || !moodData.moodboard) throw new Error("Incomplete board data received from server");
      
      setStoryboard(storyData.storyboard);
      setMoodboard(moodData.moodboard);
      setShowResult(true);
      if (user) {
        await saveCreation('board', boardPrompt, JSON.stringify({ storyboard: storyData.storyboard, moodboard: moodData.moodboard }));
      }
    } catch (e: any) {
      console.error(e);
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleChat = async () => {
    if (!chatInput.trim()) return;
    
    const userMsg: Message = { role: 'user', content: chatInput };
    const newMessages = [...chatMessages, userMsg];
    setChatMessages(newMessages);
    setChatInput('');
    setLoading(true);
    
    try {
      const res = await fetch('/api/creative/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages })
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to get response");
      
      setChatMessages(prev => [...prev, { role: 'assistant', content: data.text }]);
    } catch (e: any) {
      console.error(e);
      alert(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveChat = async () => {
    if (chatMessages.length === 0 || !user) return;
    try {
      await saveCreation('chat', 'Brainstorm Session', JSON.stringify(chatMessages));
      alert('Brainstorm session archived in the vault!');
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleNewChat = () => {
    if (chatMessages.length > 0) {
      setChatMessages([]);
    }
  };

  const startVoiceInput = (targetSetter: (val: string) => void) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice recognition not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.onstart = () => setIsRecording(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results[event.results.length - 1][0].transcript;
      targetSetter(transcript);
    };
    recognition.onend = () => setIsRecording(false);
    recognition.start();
  };

  const handleImageRefUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setReferenceImage(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            setReferenceImage(event.target?.result as string);
          };
          reader.readAsDataURL(file);
        }
      }
    }
  };

  const navItems = [
    { id: 'chat', label: 'BRAINSTORM AI', icon: Sparkles, color: 'bg-[#7B2CBF]' },
    { id: 'script', label: 'SCRIPT WRITER', icon: PenLine, color: 'bg-[#FF2E63]' },
    { id: 'image', label: 'IMAGE STUDIO', icon: ImageIcon, color: 'bg-[#00ADB5]' },
    { id: 'boards', label: 'BOARD DESIGN', icon: Layout, color: 'bg-[#FF9F1C]' },
    { id: 'history', label: 'COMIC VAULT', icon: History, color: 'bg-black' },
  ];

  // Drag-to-dismiss states
  const dragY = useMotionValue(0);
  const opacity = useTransform(dragY, [0, 400], [1, 0]);

  return (
    <div className="flex h-screen bg-[#FFF0E0] text-black overflow-hidden comic-dots">
      {/* Heavy-Duty Sidebar */}
      <AnimatePresence mode="wait">
        {isSidebarOpen && (
          <motion.div
            id="sidebar"
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            transition={{ type: 'spring', damping: 15, stiffness: 120 }}
            className="w-[300px] bg-[#FFD700] border-r-8 border-black flex flex-col z-50 absolute md:relative h-full shadow-[10px_0px_0px_0px_rgba(0,0,0,1)]"
          >
            <div className="p-8 flex justify-between items-center bg-black text-white">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#FF2E63] border-2 border-white rounded-md flex items-center justify-center text-white transform rotate-3 shadow-[4px_4px_0px_0px_#FFF]">
                  <Sparkles size={24} />
                </div>
                <h1 className="font-black text-2xl uppercase tracking-tighter">COMIC STUDIO</h1>
              </div>
              <button onClick={toggleSidebar} className="p-1 border-2 border-white md:hidden">
                <X size={24} />
              </button>
            </div>

            <nav className="flex-1 p-6 space-y-4">
              {navItems.map((item) => (
                <button
                  id={`nav-${item.id}`}
                  key={item.id}
                  onClick={() => {
                    setActiveView(item.id as View);
                    setShowResult(false);
                  }}
                  className={`w-full flex items-center gap-4 px-6 py-4 border-4 border-black text-left transform hover:-translate-y-1 transition-all group ${
                    activeView === item.id 
                    ? `${item.color} translate-x-2 shadow-[6px_6px_0px_0px_#000] text-white` 
                    : 'bg-white hover:shadow-[6px_6px_0px_0px_#000]'
                  }`}
                >
                  <item.icon size={28} className="stroke-[3px]" />
                  <span className="font-black italic text-lg leading-none">{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="p-6 space-y-4">
              {user ? (
                <div className="bg-white border-4 border-black p-4 shadow-[4px_4px_0px_0px_#000] flex items-center gap-3">
                  <div className="w-10 h-10 bg-black rounded-full overflow-hidden border-2 border-black">
                    <img src={user.photoURL || ''} alt="User" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[10px] font-black uppercase truncate">{user.displayName}</p>
                    <button onClick={handleLogout} className="text-[8px] font-black uppercase bg-black text-white px-2 py-0.5 mt-1 hover:bg-[#FF2E63] transition-colors">Logout</button>
                  </div>
                  <LogOut size={16} />
                </div>
              ) : (
                <button 
                  onClick={handleLogin}
                  disabled={isAuthLoading}
                  className={`w-full bg-white border-4 border-black p-4 font-black flex items-center justify-center gap-2 hover:bg-[#FFD700] shadow-[4px_4px_0px_0px_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all uppercase ${isAuthLoading ? 'opacity-50' : ''}`}
                >
                   {isAuthLoading ? (
                     <Loader2 size={20} className="animate-spin" />
                   ) : (
                     <LogIn size={20} />
                   )}
                   {isAuthLoading ? 'Connecting...' : 'Login with Google'}
                </button>
              )}
              <div className="bg-black text-white border-4 border-white p-4 rotate-[-2deg] shadow-[4px_4px_0px_0px_#FF2E63]">
                <p className="text-xs uppercase font-black tracking-widest italic">ALPHA_BUILD_V3</p>
                <p className="mt-1 text-[10px] opacity-70">NEO-BRUTALISM ENGINE 1.0</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dynamic Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-transparent relative">
        <header className="h-20 bg-white border-b-8 border-black flex items-center px-8 justify-between relative z-10 shadow-[0px_4px_0px_0px_rgba(0,0,0,1)]">
          {!isSidebarOpen && (
            <button 
              onClick={toggleSidebar} 
              className="bg-[#FFD700] border-4 border-black p-2 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:translate-y-px hover:shadow-none transition-all"
            >
              <Menu size={28} />
            </button>
          )}
          <div className="flex-1 flex justify-center">
            <div className="bg-black text-white px-8 py-2 transform -skew-x-12 border-x-4 border-white">
              <span className="text-lg font-black uppercase tracking-[0.2em] italic">
                {navItems.find(v => v.id === activeView)?.label}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4">
             {user && (
               <button 
                 onClick={() => setShowProfile(true)}
                 className="bg-[#FFD700] p-2 border-4 border-black shadow-[4px_4px_0px_0px_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all flex items-center gap-2 group"
               >
                 <UserIcon size={24} className="group-hover:rotate-12 transition-transform" />
                 <span className="hidden md:inline font-black uppercase text-sm">PROFILE</span>
               </button>
             )}
             {!user && (
               <button onClick={handleLogin} className="bg-[#FF2E63] text-white px-4 py-2 border-4 border-black font-black uppercase italic text-xs hover:bg-[#D41B4B] transition-colors shadow-[4px_4px_0px_0px_#000]">
                 JOIN TEAM
               </button>
             )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-8 relative">
          <AnimatePresence mode="wait">
            {activeView === 'chat' && (
              <motion.div
                key="chat"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="max-w-4xl mx-auto h-[75vh] flex flex-col bg-white border-8 border-black shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]"
              >
                <div className="bg-[#7B2CBF] p-4 border-b-4 border-black text-white flex justify-between items-center">
                  <div className="flex items-center gap-3">
                    <Sparkles className="animate-pulse text-[#FFD700]" />
                    <h2 className="font-black italic uppercase tracking-tighter text-2xl">BRAINSTORM STRATEGIST</h2>
                  </div>
                  <div className="flex items-center gap-4">
                    <button 
                      onClick={handleNewChat}
                      className="bg-white text-black px-3 py-1 border-2 border-black font-black text-xs uppercase hover:bg-gray-100 transition-colors"
                    >
                      CLEAR
                    </button>
                    <button 
                      onClick={handleSaveChat}
                      disabled={chatMessages.length === 0 || !user}
                      className="bg-[#FFD700] text-black px-3 py-1 border-2 border-black font-black text-xs uppercase hover:bg-white transition-colors disabled:opacity-50"
                    >
                      SAVE
                    </button>
                    <div className="hidden sm:flex items-center gap-2 border-l-2 border-black/20 pl-4">
                      <span className="w-3 h-3 bg-green-400 rounded-full animate-ping" />
                      <span className="text-xs font-black tracking-widest">ONLINE</span>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-fixed">
                  {chatMessages.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-center p-10 opacity-30 select-none">
                      <Sparkles size={80} className="mb-4" />
                      <p className="font-black text-3xl uppercase italic leading-tight">
                        THE CREATIVE VOID IS HUNGRY...<br/>
                        <span className="text-sm">DROP YOUR FIRST SEED.</span>
                      </p>
                    </div>
                  )}
                  {chatMessages.map((msg, i) => (
                    <motion.div 
                      key={i}
                      initial={{ x: msg.role === 'user' ? 20 : -20, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[85%] p-6 border-4 border-black font-bold text-xl shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] ${
                        msg.role === 'user' ? 'bg-[#00ADB5] text-white' : 'bg-[#FFD700]'
                      }`}>
                        <div className="text-[10px] uppercase font-black mb-2 opacity-60">
                          {msg.role === 'user' ? 'VISUALIZER' : 'STRATEGIST'}
                        </div>
                        <p className="whitespace-pre-wrap leading-tight">{msg.content}</p>
                      </div>
                    </motion.div>
                  ))}
                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-black text-white p-4 font-black flex items-center gap-3 italic animate-pulse">
                        <Loader2 className="animate-spin" />
                        THINKING...
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-6 border-t-8 border-black bg-[#F8F9FA]">
                  <div className="flex flex-col md:flex-row gap-4">
                    <div className="flex-1 relative">
                      <textarea 
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleChat();
                          }
                        }}
                        placeholder="CONVEY YOUR THOUGHTS..."
                        className="w-full bg-white border-4 border-black p-4 pr-16 font-black text-xl outline-none resize-none h-24 placeholder:text-gray-300"
                      />
                      <div className="absolute right-4 top-4">
                        <button 
                          type="button"
                          onClick={() => startVoiceInput(setChatInput)}
                          className={`p-2 border-2 border-black ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white hover:bg-gray-200'}`}
                        >
                          <Mic size={24} />
                        </button>
                      </div>
                    </div>
                    <button 
                      onClick={handleChat}
                      disabled={loading || !chatInput.trim()}
                      className="bg-black text-white px-10 py-6 border-4 border-black hover:bg-[#7B2CBF] transition-all disabled:opacity-50 flex items-center justify-center shadow-[6px_6px_0px_0px_#000]"
                    >
                      <Send size={32} />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {activeView === 'script' && (
              <motion.div
                key="script"
                initial={{ rotate: -1, scale: 0.9, opacity: 0 }}
                animate={{ rotate: 0, scale: 1, opacity: 1 }}
                exit={{ scale: 1.1, opacity: 0 }}
                className="max-w-4xl mx-auto space-y-12"
              >
                <section className="bg-[#00ADB5] border-8 border-black p-10 shadow-[12px_12px_0px_0px_rgba(0,0,0,1)] relative">
                   <div className="absolute -top-6 -right-6 bg-white border-4 border-black px-4 py-2 rotate-6 font-black text-sm z-20 uppercase">Script Engine</div>
                   {!user && (
                     <div className="mb-6 bg-black text-[#FFD700] p-4 border-4 border-[#FFD700] text-center font-black animate-pulse">
                        LOGIN TO SAVE YOUR CREATIONS!
                     </div>
                   )}
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                     <div>
                       <label className="font-black uppercase italic mb-2 block">SELECT PLATFORM</label>
                       <select 
                        value={platform} 
                        onChange={(e) => setPlatform(e.target.value)}
                        className="w-full bg-white border-4 border-black p-4 font-black uppercase italic text-lg outline-none"
                       >
                         <option>Instagram</option>
                         <option>TikTok</option>
                         <option>LinkedIn</option>
                       </select>
                     </div>
                     <div>
                       <label className="font-black uppercase italic mb-2 block">SELECT TONE</label>
                       <select 
                        value={tone} 
                        onChange={(e) => setTone(e.target.value)}
                        className="w-full bg-white border-4 border-black p-4 font-black uppercase italic text-lg outline-none"
                       >
                         <option>Professional</option>
                         <option>Hyper-Energy</option>
                         <option>Sarcastic</option>
                       </select>
                     </div>
                   </div>
                   <div className="relative">
                     <textarea 
                       value={scriptPrompt}
                       onPaste={handlePaste}
                       onChange={(e) => setScriptPrompt(e.target.value)}
                       placeholder="DESCRIBE YOUR VISION HERE... (OR PASTE IMAGE)"
                       className="w-full h-40 bg-white border-4 border-black p-8 pr-16 font-black text-xl placeholder:text-gray-300 outline-none resize-none"
                     />
                     <div className="absolute top-4 right-4 flex flex-col gap-2">
                        <button 
                          type="button"
                          onClick={() => startVoiceInput(setScriptPrompt)}
                          className={`p-2 border-2 border-black ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white hover:bg-gray-100'}`}
                        >
                          <Mic size={20} />
                        </button>
                        <label className="p-2 border-2 border-black bg-white hover:bg-gray-100 cursor-pointer">
                          <Paperclip size={20} />
                          <input type="file" className="hidden" accept="image/*" onChange={handleImageRefUpload} />
                        </label>
                     </div>

                     {referenceImage && (
                        <div className="mt-4 p-4 bg-black/10 border-4 border-black border-dashed flex items-center justify-between">
                           <div className="flex items-center gap-4">
                              <img src={referenceImage} className="h-16 w-16 object-cover border-2 border-black" alt="Ref" />
                              <span className="font-black italic uppercase text-sm">IMAGE REFERENCE ATTACHED</span>
                           </div>
                           <button onClick={() => setReferenceImage(null)} className="text-[#FF2E63] font-black underline">REMOVE</button>
                        </div>
                     )}

                     <button 
                       onClick={handleGenerateScript}
                       disabled={loading || !scriptPrompt}
                       className="mt-6 w-full bg-black text-white py-6 border-4 border-white font-black text-2xl uppercase tracking-tighter hover:bg-[#FF2E63] transform hover:-translate-y-1 active:translate-y-1 transition-all disabled:opacity-50 relative overflow-hidden"
                     >
                       {loading && (
                         <motion.div 
                           initial={{ x: "-100%" }}
                           animate={{ x: "100%" }}
                           transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                           className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-50"
                         />
                       )}
                       {loading ? "PROCESSING..." : "ACTIVATE GENERATOR"}
                     </button>
                   </div>
                </section>
              </motion.div>
            )}

            {activeView === 'image' && (
              <motion.div
                key="image"
                initial={{ x: 100, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                className="max-w-4xl mx-auto space-y-12"
              >
                <section className="bg-[#FF9F1C] border-8 border-black p-10 shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]">
                  <h2 className="text-4xl font-black uppercase tracking-tighter mb-8 italic outline-text">IMAGE SYNTHESIZER</h2>
                  <div className="relative">
                    <textarea 
                      value={imagePrompt}
                      onPaste={handlePaste}
                      onChange={(e) => setImagePrompt(e.target.value)}
                      placeholder="DESCRIBE THE VISUAL PROPHECY... (OR PASTE REFERENCE)"
                      className="w-full h-40 bg-white border-4 border-black p-8 pr-16 font-black text-xl placeholder:text-gray-300 outline-none resize-none mb-6"
                    />
                    <div className="absolute top-4 right-4 flex flex-col gap-2">
                        <button 
                          onClick={() => startVoiceInput(setImagePrompt)}
                          className={`p-2 border-2 border-black ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white hover:bg-gray-100'}`}
                        >
                          <Mic size={20} />
                        </button>
                        <label className="p-2 border-2 border-black bg-white hover:bg-gray-100 cursor-pointer">
                          <ImagePlus size={20} />
                          <input type="file" className="hidden" accept="image/*" onChange={handleImageRefUpload} />
                        </label>
                    </div>
                  </div>

                  {referenceImage && (
                    <div className="mb-6 p-4 bg-black/10 border-4 border-black border-dashed flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <img src={referenceImage} className="h-16 w-16 object-cover border-2 border-black" alt="Ref" />
                          <span className="font-black italic uppercase text-sm">STYLE REFERENCE LOADED</span>
                        </div>
                        <button onClick={() => setReferenceImage(null)} className="text-[#FF2E63] font-black underline">EJECT</button>
                    </div>
                  )}

                  <button 
                    onClick={handleGenerateImage}
                    disabled={loading || !imagePrompt}
                    className="w-full bg-[#7B2CBF] text-white py-6 border-4 border-black font-black text-2xl uppercase italic shadow-[6px_6px_0px_0px_#000] active:shadow-none active:translate-x-1 active:translate-y-1 transition-all relative overflow-hidden"
                  >
                    {loading && (
                      <motion.div 
                        initial={{ left: "-100%" }}
                        animate={{ left: "100%" }}
                        transition={{ repeat: Infinity, duration: 1, ease: "easeInOut" }}
                        className="absolute top-0 bottom-0 w-1/2 bg-gradient-to-r from-transparent via-white/10 to-transparent"
                      />
                    )}
                    {loading ? "SYNTHESIZING..." : "MANIFEST VISUAL"}
                  </button>
                </section>
              </motion.div>
            )}

            {activeView === 'boards' && (
              <motion.div
                key="boards"
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="max-w-6xl mx-auto space-y-12 pb-20"
              >
                 <section className="bg-[#FFD700] border-8 border-black p-10 shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]">
                    <div className="flex justify-between items-end mb-8">
                       <h2 className="text-4xl font-black uppercase italic outline-text">CREATIVE CANVAS</h2>
                       <div className="flex border-4 border-black bg-black p-1 gap-1">
                         <button 
                           onClick={() => setBoardType('storyboard')}
                           className={`px-4 py-2 font-black text-xs uppercase transition-colors ${boardType === 'storyboard' ? 'bg-[#FF2E63] text-white' : 'bg-white text-black hover:bg-gray-100'}`}
                         >
                           STORYBOARD
                         </button>
                         <button 
                           onClick={() => setBoardType('moodboard')}
                           className={`px-4 py-2 font-black text-xs uppercase transition-colors ${boardType === 'moodboard' ? 'bg-[#00ADB5] text-white' : 'bg-white text-black hover:bg-gray-100'}`}
                         >
                           MOODBOARD
                         </button>
                       </div>
                    </div>
                      <div className="flex flex-col gap-6">
                        <div className="relative">
                          <textarea 
                            value={boardPrompt}
                            onPaste={handlePaste}
                            onChange={(e) => setBoardPrompt(e.target.value)}
                            placeholder={`DESCRIBE YOUR ${boardType.toUpperCase()} VISION...`}
                            className="w-full h-32 bg-white border-4 border-black p-6 pr-32 font-black text-xl outline-none resize-none"
                          />
                          <div className="absolute right-4 top-4 flex gap-2">
                             <button 
                                type="button"
                                onClick={() => startVoiceInput(setBoardPrompt)}
                                className={`p-2 border-2 border-black ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white hover:bg-gray-100'}`}
                              >
                                <Mic size={20} />
                              </button>
                              <label className="p-2 border-2 border-black bg-white hover:bg-gray-100 cursor-pointer">
                                <ImagePlus size={20} />
                                <input type="file" className="hidden" accept="image/*" onChange={handleImageRefUpload} />
                              </label>
                          </div>
                        </div>

                        {referenceImage && (
                          <div className="p-4 bg-black/10 border-4 border-black border-dashed flex items-center justify-between">
                              <div className="flex items-center gap-4">
                                <img src={referenceImage} className="h-16 w-16 object-cover border-2 border-black" alt="Ref" />
                                <span className="font-black italic uppercase text-sm">CONCEPT ART REGISTERED</span>
                              </div>
                              <button onClick={() => setReferenceImage(null)} className="text-[#FF2E63] font-black underline">CLEAR</button>
                          </div>
                        )}

                        <button 
                          onClick={handleGenerateBoards}
                          disabled={loading || !boardPrompt}
                          className="bg-black text-white px-12 py-6 border-4 border-[#FF2E63] font-black text-2xl uppercase italic hover:bg-[#FF2E63] transition-all disabled:opacity-50 relative overflow-hidden shadow-[8px_8px_0px_0px_#000]"
                        >
                          {loading && (
                            <motion.div 
                              animate={{ 
                                boxShadow: ["0 0 0 0px rgba(255,46,99,0)", "0 0 0 20px rgba(255,46,99,0.2)", "0 0 0 40px rgba(255,46,99,0)"]
                              }}
                              transition={{ repeat: Infinity, duration: 1.5 }}
                              className="absolute inset-0 border-4 border-[#FF2E63]"
                            />
                          )}
                          {loading ? "ARCHITECTING..." : "GENERATE ASSETS"}
                        </button>
                     </div>
                 </section>
              </motion.div>
            )}

            {activeView === 'history' && (
              <motion.div
                key="history"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="max-w-6xl mx-auto space-y-8"
              >
                <div className="flex justify-between items-end">
                   <h2 className="text-5xl font-black italic uppercase tracking-tighter outline-text">COMIC VAULT</h2>
                   <p className="font-black text-gray-400 italic">{historyItems.length} ITEMS ARCHIVED</p>
                </div>
                
                {historyItems.length === 0 ? (
                  <div className="bg-white border-8 border-black border-dashed p-20 text-center">
                    <p className="font-black text-4xl text-gray-200 uppercase tracking-widest italic">VAULT EMPTY</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {historyItems.map((item) => (
                      <motion.div 
                        key={item.id}
                        layout
                        className="bg-white border-4 border-black p-6 shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] flex flex-col group"
                      >
                         <div className="flex justify-between items-start mb-4">
                            <div className="bg-black text-white px-3 py-1 font-black text-[10px] uppercase italic">
                              {item.type}
                            </div>
                            <button 
                              onClick={() => deleteCreation(item.id)}
                              className="text-gray-300 hover:text-[#FF2E63] transition-colors"
                            >
                              <Trash2 size={18} />
                            </button>
                         </div>
                         <div className="flex-1">
                            {item.type === 'image' && (
                              <img src={item.content} alt="Vault" className="w-full border-2 border-black mb-4 grayscale group-hover:grayscale-0 transition-all" />
                            )}
                            <h4 className="font-black uppercase italic mb-2 line-clamp-1">{item.prompt}</h4>
                            <p className="text-[10px] text-gray-400 font-bold uppercase">
                              {item.createdAt?.toDate?.()?.toLocaleDateString() || 'Recently'}
                            </p>
                         </div>
                         <button 
                           onClick={() => {
                             if (item.type === 'script') setScriptResponse(item.content);
                             else if (item.type === 'image') setGeneratedImage(item.content);
                             else if (item.type === 'board') {
                                const data = JSON.parse(item.content);
                                setStoryboard(data.storyboard);
                                setMoodboard(data.moodboard);
                             }
                             setActiveView(item.type === 'board' ? ('boards' as View) : (item.type as View));
                             setShowResult(true);
                           }}
                           className="mt-6 w-full bg-black text-white py-2 font-black uppercase text-xs hover:bg-[#FF2E63] transition-colors"
                         >
                           VIEW ARCHIVE
                         </button>
                      </motion.div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* DRAG-TO-DISMISS RESULT OVERLAY */}
        <AnimatePresence>
          {showResult && (
            <>
              {/* Dimmer Backdrop */}
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/60 backdrop-blur-md z-[60]"
              />
              
              {/* Result Panel (The Drag Target) */}
              <motion.div 
                id="result-panel"
                style={{ y: dragY, opacity }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 500 }}
                dragElastic={0.2}
                onDragEnd={(e, info) => {
                  if (info.offset.y > 200) {
                    setShowResult(false);
                    dragY.set(0);
                  } else {
                    dragY.set(0);
                  }
                }}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 30, stiffness: 300 }}
                className="absolute inset-x-0 bottom-0 h-[85vh] bg-white border-t-8 border-black z-[70] shadow-[0px_-10px_0px_0px_rgba(0,0,0,1)] flex flex-col"
              >
                {/* Loading Progress Bar */}
                {loading && (
                  <div className="absolute top-0 left-0 right-0 h-2 z-[80] overflow-hidden">
                    <motion.div 
                      className="h-full bg-[#FF2E63] w-full"
                      initial={{ scaleX: 0, originX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 10, ease: "easeOut" }}
                    />
                  </div>
                )}
                {/* Drag Handle */}
                <div className="h-14 bg-[#FFD700] border-b-8 border-black flex items-center justify-center cursor-ns-resize shadow-inner">
                   <GripHorizontal size={40} strokeWidth={4} />
                   <div className="absolute right-6 top-1/2 -translate-y-1/2">
                      <button onClick={() => setShowResult(false)} className="bg-black text-white p-1 hover:bg-[#FF2E63] transition-colors border-2 border-black">
                        <X size={20} />
                      </button>
                   </div>
                </div>

                <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
                   {activeView === 'script' && (
                     <div className="space-y-8 max-w-3xl mx-auto">
                        <div className="bg-black p-10 border-4 border-[#FF2E63] shadow-[8px_8px_0px_0px_#FF2E63]">
                           <h3 className="text-[#FF2E63] font-black text-4xl mb-6 italic uppercase tracking-tighter">THE MANIFESTO</h3>
                           <p className="text-white font-mono text-lg leading-relaxed whitespace-pre-wrap">{scriptResponse}</p>
                        </div>
                     </div>
                   )}

                   {activeView === 'image' && generatedImage && (
                     <div className="flex flex-col items-center gap-12">
                        <div className="bg-black p-4 border-8 border-black shadow-[15px_15px_0px_0px_rgba(0,0,0,1)] max-w-2xl w-full">
                           <img src={generatedImage} alt="Final Result" className="w-full border-4 border-white" />
                        </div>
                        <div className="bg-[#00ADB5] border-8 border-black p-8 w-full max-w-2xl shadow-[10px_10px_0px_0px_rgba(0,0,0,1)]">
                           <h4 className="font-black text-2xl uppercase mb-6 italic text-white underline-offset-8 underline decoration-black">REFINEMENT TOOLS</h4>
                           <div className="flex gap-4">
                              <input 
                                type="text" 
                                value={editPrompt}
                                onChange={(e) => setEditPrompt(e.target.value)}
                                placeholder="ALTER THE REALITY..."
                                className="flex-1 bg-white border-4 border-black p-4 font-black outline-none"
                              />
                              <button 
                                onClick={handleEditImage}
                                disabled={loading || !editPrompt}
                                className="bg-black text-white px-8 font-black uppercase italic hover:bg-[#FF2E63] transition-all"
                              >
                                {loading ? "WORKING..." : "EVOLVE"}
                              </button>
                           </div>
                        </div>
                     </div>
                   )}

                   {activeView === 'boards' && (
                     <div className="space-y-12">
                        <div className="flex border-4 border-black bg-black p-1 gap-1 max-w-fit mx-auto shadow-[6px_6px_0px_0px_#000]">
                          <button 
                            onClick={() => setBoardType('storyboard')}
                            className={`px-8 py-3 font-black text-sm uppercase transition-colors ${boardType === 'storyboard' ? 'bg-[#FF2E63] text-white' : 'bg-white text-black hover:bg-gray-100'}`}
                          >
                            STORYBOARD
                          </button>
                          <button 
                            onClick={() => setBoardType('moodboard')}
                            className={`px-8 py-3 font-black text-sm uppercase transition-colors ${boardType === 'moodboard' ? 'bg-[#00ADB5] text-white' : 'bg-white text-black hover:bg-gray-100'}`}
                          >
                            MOODBOARD
                          </button>
                        </div>

                        {boardType === 'moodboard' && moodboard && (
                          <motion.div 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="space-y-10"
                          >
                             <div className="bg-white border-8 border-black p-12 shadow-[20px_20px_0px_0px_#000]">
                                <div className="flex justify-between items-center mb-10">
                                   <h3 className="font-black text-5xl uppercase italic outline-text">STYLE DNA</h3>
                                   <Palette size={48} className="text-[#00ADB5]" />
                                </div>
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
                                   <div className="lg:col-span-2">
                                      <label className="font-black text-black text-sm uppercase mb-4 block underline decoration-4 decoration-[#00ADB5]">COLOR PALETTE</label>
                                      <div className="flex h-32 border-4 border-black overflow-hidden bg-black p-1 gap-1">
                                         {moodboard.color_palette.map((c, i) => (
                                           <div key={i} style={{ backgroundColor: c }} className="flex-1 group relative">
                                              <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/40 text-white font-black text-xs transition-opacity">{c}</span>
                                           </div>
                                         ))}
                                      </div>
                                   </div>
                                   <div>
                                      <label className="font-black text-black text-sm uppercase mb-4 block underline decoration-4 decoration-[#FF2E63]">TYPOGRAPHY</label>
                                      <div className="bg-gray-50 border-4 border-black p-6 h-32 flex items-center justify-center">
                                         <p className="font-black text-3xl italic text-black text-center">{moodboard.typography}</p>
                                      </div>
                                   </div>
                                </div>
                             </div>

                             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="bg-[#00ADB5] border-8 border-black p-10 shadow-[10px_10px_0px_0px_#000]">
                                   <h4 className="font-black text-2xl text-white uppercase italic mb-6">STYLE KEYWORDS</h4>
                                   <div className="flex flex-wrap gap-3">
                                      {moodboard.style_keywords.map((kw, i) => (
                                         <span key={i} className="bg-black text-white px-4 py-2 font-black text-xs uppercase italic border-2 border-white">{kw}</span>
                                      ))}
                                   </div>
                                </div>
                                <div className="bg-[#FF9F1C] border-8 border-black p-10 shadow-[10px_10px_0px_0px_#000]">
                                   <h4 className="font-black text-2xl text-black uppercase italic mb-6">VISUAL DIRECTION</h4>
                                   <p className="font-bold text-lg leading-tight uppercase italic">{moodboard.imagery_description}</p>
                                </div>
                             </div>
                          </motion.div>
                        )}

                        {boardType === 'storyboard' && storyboard.length > 0 && (
                           <motion.div 
                             initial={{ opacity: 0, y: 20 }}
                             animate={{ opacity: 1, y: 0 }}
                             className="grid grid-cols-1 gap-20"
                           >
                               {storyboard.map((s, i) => (
                                 <div key={i} className="bg-white border-8 border-black p-12 shadow-[20px_20px_0px_0px_rgba(0,0,0,1)] transform hover:scale-[1.01] transition-transform">
                                   <div className="flex justify-between items-center mb-8">
                                      <div className="bg-black text-white px-8 py-4 font-black text-2xl italic shadow-[6px_6px_0px_0px_#FF2E63]">PANEL {i+1}</div>
                                      <p className="font-black text-gray-300 italic text-xl uppercase">SCENE_0{i+1}</p>
                                   </div>
                                   <div className="aspect-[21/9] bg-gray-50 border-4 border-black border-dashed mb-10 flex items-center justify-center p-16 text-center italic font-black text-gray-400 text-3xl leading-tight">
                                       {s.visual_prompt}
                                   </div>
                                   <div className="space-y-6">
                                     <h4 className="font-black text-5xl uppercase italic tracking-tighter underline decoration-[12px] decoration-[#FFD700] underline-offset-8">{s.scene}</h4>
                                     <p className="font-bold text-2xl text-gray-800 leading-relaxed bg-[#FFF0E0] p-8 border-l-8 border-[#FF2E63]">{s.description}</p>
                                   </div>
                                 </div>
                               ))}
                           </motion.div>
                        )}
                     </div>
                   )}

                   {activeView === 'history' && (
                      <div className="mt-20 text-center">
                         <p className="font-black text-gray-300 uppercase tracking-[0.5em] italic">END OF CONTENT - DRAG DOWN TO DISMISS</p>
                      </div>
                   )}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* PROFILE OVERLAY */}
        <AnimatePresence>
          {showProfile && (
            <>
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowProfile(false)}
                className="fixed inset-0 bg-black/80 backdrop-blur-xl z-[80]"
              />
              <motion.div 
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="fixed top-0 right-0 h-full w-full max-w-xl bg-[#FFF0E0] border-l-8 border-black z-[90] shadow-[-20px_0px_0px_0px_rgba(0,0,0,1)] overflow-y-auto custom-scrollbar"
              >
                <div className="p-12 space-y-12">
                  <div className="flex justify-between items-center bg-black text-white p-6 border-4 border-black">
                    <h2 className="text-4xl font-black italic uppercase tracking-tighter">SECRET_PROFILE</h2>
                    <button onClick={() => setShowProfile(false)} className="hover:text-[#FF2E63] transition-colors">
                      <X size={32} />
                    </button>
                  </div>

                  <div className="bg-white border-8 border-black p-8 shadow-[12px_12px_0px_0px_#FF2E63]">
                    <div className="flex items-center gap-6">
                      <div className="w-24 h-24 bg-[#FFD700] border-4 border-black flex items-center justify-center transform rotate-3">
                        <UserIcon size={48} />
                      </div>
                      <div>
                        <p className="text-sm font-black text-gray-400 uppercase">IDENTIFIED AGENT</p>
                        <h3 className="text-2xl font-black uppercase truncate max-w-[200px]">{user?.displayName || user?.email?.split('@')[0]}</h3>
                        <p className="text-xs font-bold text-gray-500 uppercase">{user?.email}</p>
                      </div>
                    </div>
                  </div>

                  {/* Connectors Section */}
                  <section className="bg-white border-8 border-black p-8 shadow-[12px_12px_0px_0px_#7B2CBF]">
                    <h3 className="text-4xl font-black uppercase italic mb-8 flex items-center gap-4">
                      <Plus className="text-[#7B2CBF]" size={36} />
                      CORE_LINKER
                    </h3>
                    
                    <div className="space-y-6">
                      <div className="flex flex-col gap-4">
                        <input 
                          type="text" 
                          placeholder="SERVICE NAME"
                          value={connName}
                          onChange={(e) => setConnName(e.target.value)}
                          className="bg-white border-4 border-black p-4 font-black uppercase outline-none text-sm"
                        />
                        <div className="grid grid-cols-2 gap-4">
                          <select 
                            value={connType}
                            onChange={(e) => setConnType(e.target.value as any)}
                            className="bg-white border-4 border-black p-4 font-black uppercase outline-none text-xs"
                          >
                            <option value="mcp">MCP_PROTOCOL</option>
                            <option value="webhook">WEBHOOK_URL</option>
                            <option value="api">DIRECT_API</option>
                          </select>
                          <button 
                            onClick={handleAddConnector}
                            disabled={loading || !connName || !connUrl}
                            className="bg-[#7B2CBF] text-white border-4 border-black font-black uppercase italic shadow-[4px_4px_0px_0px_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition-all text-xs"
                          >
                            {loading ? "LINKING..." : "ACTIVATE"}
                          </button>
                        </div>
                        <input 
                          type="text" 
                          placeholder="ENDPOINT URL / LINK"
                          value={connUrl}
                          onChange={(e) => setConnUrl(e.target.value)}
                          className="w-full bg-white border-4 border-black p-4 font-black outline-none text-sm"
                        />
                      </div>

                      <div className="mt-8 space-y-4">
                        {connectors.map((conn) => (
                          <div key={conn.id} className="bg-[#F8F9FA] border-4 border-black p-4 shadow-[4px_4px_0px_0px_#000] group relative flex items-center gap-4">
                            <div className={`w-4 h-4 shrink-0 ${conn.type === 'mcp' ? 'bg-[#FF2E63]' : conn.type === 'webhook' ? 'bg-[#00ADB5]' : 'bg-[#FF9F1C]'} border-2 border-black`} />
                            <div className="flex-1 min-w-0">
                              <h4 className="font-black uppercase text-sm mb-1 truncate">{conn.name}</h4>
                              <p className="text-[8px] font-mono text-gray-400 truncate">{conn.url}</p>
                            </div>
                            <button 
                              onClick={() => deleteConnector(conn.id)}
                              className="text-gray-400 hover:text-[#FF2E63] transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>

                  <button 
                    onClick={handleLogout}
                    className="w-full bg-black text-white py-6 border-8 border-black font-black text-xl uppercase italic shadow-[8px_8px_0px_0px_#FF2E63] hover:-translate-y-1 active:translate-y-0 transition-all"
                  >
                    ABANDON MISSION (LOGOUT)
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bangers&display=swap');
        
        body {
          font-family: 'Bangers', system-ui, sans-serif;
          letter-spacing: 0.05em;
        }

        .comic-dots {
          background-image: radial-gradient(rgba(0,0,0,0.1) 2px, transparent 0);
          background-size: 20px 20px;
        }
        .outline-text {
          -webkit-text-stroke: 2px black;
          color: white;
        }
        .outline-black {
          -webkit-text-stroke: 3px black;
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 12px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: #000;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #FFD700;
          border: 4px solid #000;
        }
        input, select, textarea {
          border-radius: 0 !important;
        }
        button {
          border-radius: 0 !important;
        }
      `}</style>
    </div>
  );
}
