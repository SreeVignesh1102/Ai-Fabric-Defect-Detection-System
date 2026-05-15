import { useState, useRef, useCallback, useEffect } from "react";

const API_URL = "http://127.0.0.1:8000/predict";

const ScanLine = () => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-xl">
    <div className="scan-line" />
  </div>
);

const GridOverlay = () => (
  <div className="absolute inset-0 pointer-events-none opacity-10">
    <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#38bdf8" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#grid)" />
    </svg>
  </div>
);

const PulsingDot = ({ color = "bg-emerald-400" }) => (
  <span className="relative flex h-2.5 w-2.5">
    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${color} opacity-75`} />
    <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${color}`} />
  </span>
);

const ConfidenceBar = ({ value }) => {
  const pct = Math.round(value * 100);
  const color = pct > 80 ? "#ef4444" : pct > 50 ? "#f59e0b" : "#22c55e";
  return (
    <div className="w-full">
      <div className="flex justify-between mb-1.5">
        <span className="text-xs font-mono text-slate-400 tracking-widest uppercase">Confidence</span>
        <span className="text-xs font-mono font-bold" style={{ color }}>{pct}%</span>
      </div>
      <div className="h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
        <div
          className="h-full rounded-full transition-all duration-1000 ease-out"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, #0ea5e9, ${color})`,
            boxShadow: `0 0 8px ${color}55`,
          }}
        />
      </div>
    </div>
  );
};

const BoundingBoxOverlay = ({ boxes, imageSize }) => {
  if (!boxes || boxes.length === 0 || !imageSize) return null;
  const { width: iw, height: ih } = imageSize;
  return (
    <svg
      className="absolute top-0 left-0 w-full h-full object-contain"
      viewBox={`0 0 ${iw} ${ih}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ pointerEvents: "none" }}
    >
      {boxes.map((box, i) => {
        const [x1, y1, x2, y2] = box.bbox || box;
        const conf = box.confidence ?? 1;
        const label = box.label || box.class || `Defect ${i + 1}`;
        return (
          <g key={i}>
            <rect
              x={x1} y={y1} width={x2 - x1} height={y2 - y1}
              fill="rgba(239,68,68,0.08)"
              stroke="#ef4444"
              strokeWidth="2"
              strokeDasharray="6,3"
            />
            <rect x={x1} y={y1 - 20} width={Math.min((label.length + 6) * 7, 160)} height={20} fill="#ef4444" rx="2" />
            <text x={x1 + 4} y={y1 - 5} fill="white" fontSize="11" fontFamily="monospace">
              {label} {Math.round(conf * 100)}%
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const StatusCard = ({ icon, label, value, sub, accent }) => (
  <div className="relative overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/80 p-4 backdrop-blur">
    <div className="absolute top-0 left-0 h-0.5 w-full" style={{ background: accent }} />
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 border border-slate-700 text-lg">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-mono tracking-widest text-slate-500 uppercase mb-0.5">{label}</p>
        <p className="font-bold text-sm text-slate-100 truncate" style={{ color: accent }}>{value}</p>
        {sub && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  </div>
);

export default function FabricDefectDetection() {
  const [image, setImage] = useState(null);
  const [imageSize, setImageSize] = useState(null);
  const [preview, setPreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [scanPhase, setScanPhase] = useState(0);
  const fileInputRef = useRef(null);
  const imgRef = useRef(null);

  useEffect(() => {
    if (!loading) return;
    const id = setInterval(() => setScanPhase(p => (p + 1) % 3), 600);
    return () => clearInterval(id);
  }, [loading]);

  const handleFile = (file) => {
    if (!file || !file.type.startsWith("image/")) {
      setError("Please upload a valid image file (JPEG, PNG, WebP).");
      return;
    }
    setError(null);
    setResult(null);
    setImage(file);
    const url = URL.createObjectURL(file);
    setPreview(url);
    const img = new Image();
    img.onload = () => setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
    img.src = url;
  };

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    handleFile(file);
  }, []);

  const onDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const onDragLeave = () => setIsDragging(false);

  const detect = async () => {
    if (!image) return;
    setLoading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", image);

    try {
      // Dynamic import of axios via CDN fallback using fetch
      const response = await fetch(API_URL, { method: "POST", body: formData });
      if (!response.ok) {
        const msg = await response.text().catch(() => "Unknown server error");
        throw new Error(`Server responded with ${response.status}: ${msg}`);
      }
      const data = await response.json();
      setResult(data);
    } catch (err) {
      if (err.name === "TypeError" && err.message.includes("fetch")) {
        setError("Cannot reach the prediction server at " + API_URL + ". Ensure the backend is running.");
      } else {
        setError(err.message || "Prediction failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setImage(null);
    setPreview(null);
    setResult(null);
    setError(null);
    setImageSize(null);
  };

  const firstPrediction = result?.predictions?.[0];

const defectName =
  firstPrediction?.class ??
  "NO DEFECT";
  const confidence =
  firstPrediction?.confidence ?? null;
  const boxes =
  result?.predictions?.map((p) => ({
    bbox: [
      p.x - p.width / 2,
      p.y - p.height / 2,
      p.x + p.width / 2,
      p.y + p.height / 2,
    ],
    confidence: p.confidence,
    class: p.class,
  })) || [];
  const hasDefect = result?.predictions?.length > 0;
  const fabricStatus = result ? (hasDefect ? "DEFECTIVE" : "PASS") : "—";
  const statusColor = result ? (hasDefect ? "#ef4444" : "#22c55e") : "#64748b";

  const scanLabels = ["Initializing scanner…", "Analyzing texture patterns…", "Classifying anomalies…"];

  return (
    <div className="min-h-screen bg-[#040d1a] text-slate-100 font-sans" style={{ fontFamily: "'IBM Plex Mono', 'Courier New', monospace" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;700&family=Orbitron:wght@700;900&display=swap');
        .font-display { font-family: 'Orbitron', sans-serif; }
        .font-mono-custom { font-family: 'IBM Plex Mono', monospace; }
        .scan-line {
          position: absolute;
          left: 0; right: 0;
          height: 2px;
          background: linear-gradient(90deg, transparent, #38bdf8, transparent);
          animation: scan 2s linear infinite;
          box-shadow: 0 0 12px #38bdf8;
        }
        @keyframes scan {
          0% { top: 0%; opacity: 0; }
          5% { opacity: 1; }
          95% { opacity: 1; }
          100% { top: 100%; opacity: 0; }
        }
        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .fade-in { animation: fadeSlideIn 0.4s ease forwards; }
        .corner::before, .corner::after {
          content: '';
          position: absolute;
          width: 16px; height: 16px;
          border-color: #38bdf8;
          border-style: solid;
        }
        .corner::before { top: -1px; left: -1px; border-width: 2px 0 0 2px; }
        .corner::after { bottom: -1px; right: -1px; border-width: 0 2px 2px 0; }
        .hex-badge {
          clip-path: polygon(8px 0%, calc(100% - 8px) 0%, 100% 50%, calc(100% - 8px) 100%, 8px 100%, 0% 50%);
        }
        @keyframes pulseGlow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(56,189,248,0.3); }
          50% { box-shadow: 0 0 20px 6px rgba(56,189,248,0.15); }
        }
        .glow-pulse { animation: pulseGlow 2s ease-in-out infinite; }
      `}</style>

      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#040d1a]/90 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-sky-500/10 border border-sky-500/30">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="1.5">
                  <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
                  <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
                </svg>
              </div>
              <span className="font-display text-sm font-bold text-sky-400 tracking-wider uppercase truncate">
                AI Fabric Defect Detection System
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <PulsingDot color="bg-emerald-400" />
                <span className="hidden sm:inline font-mono-custom">SYSTEM ONLINE</span>
              </div>
              <div className="hidden sm:block text-xs font-mono-custom text-slate-600 border border-slate-800 px-2 py-0.5 rounded">
                v2.4.1
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 lg:py-10">
        {/* Hero title */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 bg-sky-500/10 border border-sky-500/20 rounded-full px-4 py-1.5 text-xs font-mono-custom text-sky-400 mb-4">
            <PulsingDot color="bg-sky-400" />
            TEXTILE QUALITY INSPECTION MODULE
          </div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-wider mb-2">
            DEFECT <span className="text-sky-400">ANALYSIS</span>
          </h1>
          <p className="text-slate-500 text-sm font-mono-custom">
            Upload fabric sample → Run AI detection → Get instant quality report
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Left panel: upload + preview */}
          <div className="lg:col-span-3 space-y-4">
            {/* Drop zone */}
            {!preview ? (
              <div
                onDrop={onDrop}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onClick={() => fileInputRef.current?.click()}
                className={`relative corner rounded-xl border-2 border-dashed cursor-pointer transition-all duration-300 min-h-[320px] flex flex-col items-center justify-center gap-4 p-8 ${
                  isDragging
                    ? "border-sky-400 bg-sky-500/5 glow-pulse"
                    : "border-slate-700 bg-slate-900/50 hover:border-slate-500 hover:bg-slate-900"
                }`}
              >
                <GridOverlay />
                <div className={`flex h-16 w-16 items-center justify-center rounded-2xl border transition-all duration-300 ${isDragging ? "border-sky-400 bg-sky-500/20" : "border-slate-700 bg-slate-800"}`}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={isDragging ? "#38bdf8" : "#64748b"} strokeWidth="1.5">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
                <div className="text-center">
                  <p className="text-sm font-bold text-slate-300 mb-1">
                    {isDragging ? "Release to upload" : "Drag & drop fabric image"}
                  </p>
                  <p className="text-xs text-slate-500 font-mono-custom">or click to browse · JPEG, PNG, WebP</p>
                </div>
                <div className="flex gap-2 flex-wrap justify-center">
                  {["WOVEN", "KNITTED", "NONWOVEN", "DENIM"].map(t => (
                    <span key={t} className="hex-badge bg-slate-800 text-slate-500 text-[10px] font-bold px-3 py-0.5 tracking-widest">{t}</span>
                  ))}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={e => handleFile(e.target.files[0])} />
              </div>
            ) : (
              <div className="relative corner rounded-xl border border-slate-700 bg-slate-900/80 overflow-hidden fade-in">
                {loading && <ScanLine />}
                <div className="relative">
                  <img
                    ref={imgRef}
                    src={preview}
                    alt="Fabric sample"
                    className="w-full object-contain max-h-[420px] bg-slate-950"
                    style={{ filter: loading ? "brightness(0.7) contrast(1.1)" : "none", transition: "filter 0.5s" }}
                  />
                  {result && <BoundingBoxOverlay boxes={boxes} imageSize={imageSize} />}
                  {loading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/60 backdrop-blur-sm">
                      <div className="flex gap-1.5 mb-4">
                        {[0,1,2].map(i => (
                          <div key={i} className={`h-2 w-2 rounded-full bg-sky-400 transition-all duration-300 ${scanPhase === i ? "scale-150 opacity-100" : "opacity-30"}`} />
                        ))}
                      </div>
                      <p className="text-xs font-mono-custom text-sky-300 tracking-widest animate-pulse">
                        {scanLabels[scanPhase]}
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-t border-slate-800">
                  <span className="text-xs font-mono-custom text-slate-500 truncate max-w-[180px]">{image?.name}</span>
                  <button onClick={reset} className="text-xs text-slate-500 hover:text-red-400 transition-colors font-mono-custom flex items-center gap-1">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                    CLEAR
                  </button>
                </div>
              </div>
            )}

            {/* Detect button */}
            <button
              onClick={detect}
              disabled={!image || loading}
              className={`relative w-full py-3.5 rounded-xl font-display text-sm font-bold tracking-widest uppercase transition-all duration-300 overflow-hidden ${
                !image || loading
                  ? "bg-slate-800 text-slate-600 cursor-not-allowed border border-slate-700"
                  : "bg-sky-500 hover:bg-sky-400 text-white border border-sky-400 shadow-lg hover:shadow-sky-500/25 active:scale-[0.99]"
              }`}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/>
                  </svg>
                  ANALYZING FABRIC…
                </span>
              ) : (
                "⟡ RUN DEFECT DETECTION"
              )}
            </button>

            {/* Error */}
            {error && (
              <div className="fade-in rounded-xl border border-red-500/30 bg-red-500/5 p-4">
                <div className="flex gap-3">
                  <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                  </svg>
                  <div>
                    <p className="text-xs font-bold text-red-400 mb-0.5 font-mono-custom tracking-widest uppercase">Connection Error</p>
                    <p className="text-xs text-red-300/70 font-mono-custom">{error}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right panel: results */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="h-px flex-1 bg-slate-800" />
              <span className="text-[10px] font-mono-custom text-slate-600 tracking-widest uppercase">Analysis Report</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            {/* Status cards */}
            <div className="space-y-3">
              <StatusCard
                icon="🏭"
                label="Fabric Status"
                value={fabricStatus}
                sub={result ? (hasDefect ? "Quality control FAILED" : "Quality control PASSED") : "Awaiting analysis"}
                accent={statusColor}
              />
              <StatusCard
                icon="🔬"
                label="Defect Type"
                value={result ? (hasDefect ? defectName.toUpperCase() : "NO DEFECT") : "—"}
                sub={result ? (hasDefect ? "Anomaly detected" : "Fabric within spec") : "Run detection to identify"}
                accent={result ? (hasDefect ? "#f59e0b" : "#22c55e") : "#64748b"}
              />
              <div className="relative overflow-hidden rounded-xl border border-slate-700/60 bg-slate-900/80 p-4 backdrop-blur">
                <div className="absolute top-0 left-0 h-0.5 w-full bg-gradient-to-r from-sky-500/0 via-sky-500 to-sky-500/0" />
                <p className="text-[11px] font-mono tracking-widest text-slate-500 uppercase mb-3">Confidence Score</p>
                {confidence !== null && result ? (
                  <ConfidenceBar value={confidence} />
                ) : (
                  <div className="h-2 bg-slate-800 rounded-full border border-slate-700 relative overflow-hidden">
                    <div className="absolute inset-0 bg-slate-800 rounded-full" />
                    <p className="text-xs text-slate-600 font-mono-custom mt-2">Awaiting result</p>
                  </div>
                )}
              </div>
            </div>

            {/* Bounding boxes info */}
            {result && boxes.length > 0 && (
              <div className="fade-in rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                  <p className="text-[11px] font-mono-custom text-amber-400 tracking-widest uppercase font-bold">Defect Regions</p>
                </div>
                <p className="text-xs text-amber-300/60 font-mono-custom">{boxes.length} bounding box{boxes.length !== 1 ? "es" : ""} overlaid on image</p>
                <div className="mt-2 space-y-1">
                  {boxes.slice(0, 4).map((b, i) => (
                    <div key={i} className="flex items-center justify-between text-[11px] font-mono-custom text-slate-500">
                      <span>Region {i + 1}: {b.label || b.class || "defect"}</span>
                      {b.confidence != null && <span className="text-amber-500">{Math.round(b.confidence * 100)}%</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Raw JSON toggle */}
            {result && (
              <details className="fade-in rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
                <summary className="cursor-pointer px-4 py-2.5 text-xs font-mono-custom text-slate-500 hover:text-slate-300 transition-colors tracking-widest uppercase select-none">
                  ▸ Raw API Response
                </summary>
                <pre className="px-4 py-3 text-[11px] font-mono-custom text-sky-300/70 overflow-x-auto border-t border-slate-800 bg-slate-950/60 max-h-40">
                  {JSON.stringify(result, null, 2)}
                </pre>
              </details>
            )}

            {/* System info */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 space-y-2">
              <p className="text-[10px] font-mono-custom text-slate-600 tracking-widest uppercase mb-3">System Info</p>
              {[
                { k: "MODEL", v: "FabricNet-v2" },
                { k: "ENDPOINT", v: "POST /predict" },
                { k: "FRAMEWORK", v: "PyTorch 2.x" },
                { k: "STATUS", v: "READY" },
              ].map(({ k, v }) => (
                <div key={k} className="flex justify-between text-[11px] font-mono-custom">
                  <span className="text-slate-600">{k}</span>
                  <span className="text-slate-400">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-10 border-t border-slate-800/60 pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono-custom text-slate-700">
          <span>AI FABRIC DEFECT DETECTION SYSTEM · INDUSTRIAL QC MODULE</span>
          <span>© {new Date().getFullYear()} · TEXTILE AI DIVISION</span>
        </div>
      </main>
    </div>
  );
}