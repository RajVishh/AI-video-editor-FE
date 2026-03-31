import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent, MouseEvent } from 'react'
import './App.css'

type BackgroundMode = 'original' | 'solid' | 'image'

interface OverlayAsset {
  id: string
  file: File
  previewUrl: string
}

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5001'
const COLOR_OPTIONS = ['#111827', '#0f766e', '#1d4ed8', '#7c3aed', '#b91c1c', '#ea580c']

function App() {
  const videoInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const assetInputRef = useRef<HTMLInputElement>(null)
  const samplerVideoRef = useRef<HTMLVideoElement>(null)
  const samplerCanvasRef = useRef<HTMLCanvasElement>(null)

  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>('original')
  const [backgroundColor, setBackgroundColor] = useState('#111827')
  const [keyColor, setKeyColor] = useState('#00ff00')
  const [backgroundImage, setBackgroundImage] = useState<File | null>(null)
  const [assets, setAssets] = useState<OverlayAsset[]>([])
  const [localVideoUrl, setLocalVideoUrl] = useState('')
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [isDraggingVideo, setIsDraggingVideo] = useState(false)
  const [isDraggingImage, setIsDraggingImage] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [samplerVisible, setSamplerVisible] = useState(false)
  const [samplerReady, setSamplerReady] = useState(false)

  useEffect(() => {
    if (!videoFile) {
      setLocalVideoUrl('')
      setSamplerVisible(false)
      setSamplerReady(false)
      return
    }

    const url = URL.createObjectURL(videoFile)
    setLocalVideoUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [videoFile])

  useEffect(() => {
    if (!backgroundImage) {
      setImagePreviewUrl('')
      return
    }

    const url = URL.createObjectURL(backgroundImage)
    setImagePreviewUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [backgroundImage])

  useEffect(() => {
    return () => {
      assets.forEach((asset) => URL.revokeObjectURL(asset.previewUrl))
    }
  }, [assets])

  const openVideoPicker = () => videoInputRef.current?.click()
  const openImagePicker = () => imageInputRef.current?.click()
  const openAssetPicker = () => assetInputRef.current?.click()

  const handleVideoSelection = (event: ChangeEvent<HTMLInputElement>) => {
    setVideoFile(event.target.files?.[0] ?? null)
    setErrorMessage('')
  }

  const handleImageSelection = (event: ChangeEvent<HTMLInputElement>) => {
    setBackgroundImage(event.target.files?.[0] ?? null)
    setErrorMessage('')
  }

  const handleAssetSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    if (files.length === 0) {
      return
    }

    setAssets((current) => [...current, ...files.map(createAsset)])
    setErrorMessage('')
    event.target.value = ''
  }

  const handleVideoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingVideo(false)
    const file = event.dataTransfer.files?.[0] ?? null
    if (file) {
      setVideoFile(file)
      setErrorMessage('')
    }
  }

  const handleImageDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDraggingImage(false)
    const file = event.dataTransfer.files?.[0] ?? null
    if (file) {
      setBackgroundImage(file)
      setErrorMessage('')
    }
  }

  const captureSamplerFrame = () => {
    const video = samplerVideoRef.current
    const canvas = samplerCanvasRef.current

    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setErrorMessage('Play or scrub the preview first, then try sampling again.')
      return
    }

    const context = canvas.getContext('2d')
    if (!context) {
      setErrorMessage('Could not open the frame sampler.')
      return
    }

    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    setSamplerVisible(true)
    setSamplerReady(true)
    setErrorMessage('')
  }

  const pickColorFromCanvas = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = samplerCanvasRef.current
    if (!canvas) {
      return
    }

    const context = canvas.getContext('2d')
    if (!context) {
      return
    }

    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor((event.clientX - rect.left) * scaleX)))
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor((event.clientY - rect.top) * scaleY)))
    const [red, green, blue] = context.getImageData(x, y, 1, 1).data
    setKeyColor(rgbToHex(red, green, blue))
    setSamplerVisible(false)
  }

  const removeAsset = (id: string) => {
    setAssets((current) => {
      const asset = current.find((item) => item.id === id)
      if (asset) {
        URL.revokeObjectURL(asset.previewUrl)
      }
      return current.filter((item) => item.id !== id)
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!videoFile) {
      setErrorMessage('Please choose a video file first.')
      return
    }

    if (backgroundMode === 'image' && !backgroundImage) {
      setErrorMessage('Please upload a background image for image mode.')
      return
    }

    setIsSubmitting(true)
    setErrorMessage('')
    setVideoUrl('')

    const formData = new FormData()
    formData.append('video', videoFile)
    formData.append('backgroundMode', backgroundMode)
    formData.append('backgroundColor', backgroundColor)
    formData.append('keyColor', keyColor)

    assets.forEach((asset) => {
      formData.append('assets', asset.file)
    })

    if (backgroundMode === 'image' && backgroundImage) {
      formData.append('backgroundImage', backgroundImage)
    }

    try {
      const response = await fetch(`${API_BASE_URL}/upload`, {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null
        throw new Error(payload?.error ?? 'Video rendering failed.')
      }

      const payload = (await response.json()) as { videoUrl: string }
      setVideoUrl(`${API_BASE_URL}${payload.videoUrl}`)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Something went wrong.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace-grid">
        <form className="editor-card" onSubmit={handleSubmit}>
          <div className="card-header">
            <div>
              <p className="card-kicker">Step 1</p>
              <h2>Upload source video</h2>
            </div>
            <button className="ghost-button" type="button" onClick={openVideoPicker}>
              Browse files
            </button>
          </div>

          <div
            className={`upload-zone ${isDraggingVideo ? 'dragging' : ''}`}
            onClick={openVideoPicker}
            onDragOver={(event) => {
              event.preventDefault()
              setIsDraggingVideo(true)
            }}
            onDragLeave={() => setIsDraggingVideo(false)}
            onDrop={handleVideoDrop}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                openVideoPicker()
              }
            }}
          >
            <input ref={videoInputRef} className="hidden-input" type="file" accept="video/*" onChange={handleVideoSelection} />
            <div className="upload-icon">+</div>
            <p className="upload-title">Drag and drop your video here</p>
            <p className="upload-subtitle">Choose the clip you want to edit and decorate with auto-placed assets.</p>
            {videoFile ? <p className="file-pill">{videoFile.name}</p> : null}
          </div>

          {localVideoUrl ? (
            <section className="option-panel">
              <div className="option-title-row">
                <div>
                  <p className="option-title">Sample the screen color</p>
                  <p className="option-copy">Scrub the preview to a clean frame, capture it, and click the screen color to improve the chroma key.</p>
                </div>
                <button className="ghost-button" type="button" onClick={captureSamplerFrame}>
                  Capture current frame
                </button>
              </div>

              <video ref={samplerVideoRef} className="sampler-video" src={localVideoUrl} controls playsInline />

              <div className="key-color-row">
                <label className="color-input-row">
                  <span>Chosen key color</span>
                  <div className="key-color-inputs">
                    <input className="color-native-input" type="color" value={keyColor} onChange={(event) => setKeyColor(event.target.value)} />
                    <input type="text" value={keyColor} onChange={(event) => setKeyColor(event.target.value)} placeholder="#00ff00" />
                  </div>
                </label>
                <div className="key-color-swatch" style={{ backgroundColor: keyColor }} />
              </div>

              {samplerVisible ? (
                <div className="sampler-panel">
                  <p className="sampler-copy">Click anywhere on the captured frame to sample the screen color.</p>
                  <canvas ref={samplerCanvasRef} className={samplerReady ? 'sampler-canvas ready' : 'sampler-canvas'} onClick={pickColorFromCanvas} />
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="card-header background-header">
            <div>
              <p className="card-kicker">Step 2</p>
              <h2>Choose replacement background</h2>
            </div>
          </div>

          <div className="segmented-control" aria-label="Background mode">
            <button className={backgroundMode === 'original' ? 'segment active' : 'segment'} type="button" onClick={() => setBackgroundMode('original')}>
              Keep original
            </button>
            <button className={backgroundMode === 'solid' ? 'segment active' : 'segment'} type="button" onClick={() => setBackgroundMode('solid')}>
              Solid color
            </button>
            <button className={backgroundMode === 'image' ? 'segment active' : 'segment'} type="button" onClick={() => setBackgroundMode('image')}>
              Background image
            </button>
          </div>

          {backgroundMode === 'solid' ? (
            <section className="option-panel">
              <p className="option-title">Choose a solid fill</p>
              <div className="color-grid">
                {COLOR_OPTIONS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={backgroundColor === color ? 'color-swatch active' : 'color-swatch'}
                    style={{ backgroundColor: color }}
                    onClick={() => setBackgroundColor(color)}
                    aria-label={`Use color ${color}`}
                  />
                ))}
              </div>
              <label className="color-input-row">
                <span>Custom hex color</span>
                <input type="text" value={backgroundColor} onChange={(event) => setBackgroundColor(event.target.value)} placeholder="#111827" />
              </label>
            </section>
          ) : null}

          {backgroundMode === 'image' ? (
            <section className="option-panel">
              <div className="option-title-row">
                <p className="option-title">Upload a replacement image</p>
                <button className="ghost-button" type="button" onClick={openImagePicker}>
                  Choose image
                </button>
              </div>
              <div
                className={`image-dropzone ${isDraggingImage ? 'dragging' : ''}`}
                onClick={openImagePicker}
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDraggingImage(true)
                }}
                onDragLeave={() => setIsDraggingImage(false)}
                onDrop={handleImageDrop}
              >
                <input ref={imageInputRef} className="hidden-input" type="file" accept="image/*" onChange={handleImageSelection} />
                <p>{backgroundImage ? backgroundImage.name : 'Drop an image or click to browse'}</p>
              </div>
              {imagePreviewUrl ? (
                <div className="image-preview">
                  <img src={imagePreviewUrl} alt="Background preview" />
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="card-header background-header">
            <div>
              <p className="card-kicker">Step 3</p>
              <h2>Upload assets</h2>
            </div>
            <button className="ghost-button" type="button" onClick={openAssetPicker}>
              Upload assets
            </button>
          </div>

          <section className="option-panel">
            <input ref={assetInputRef} className="hidden-input" type="file" accept="image/*" multiple onChange={handleAssetSelection} />
            <p className="option-copy">
              Upload logos, screenshots, stickers, or product images. The editor will automatically decide their timing, safe-screen placement, and slide animation.
            </p>

            {assets.length === 0 ? (
              <div className="asset-empty">
                <p>No assets added yet.</p>
              </div>
            ) : (
              <div className="asset-list">
                {assets.map((asset, index) => (
                  <article key={asset.id} className="asset-card">
                    <div className="asset-head">
                      <div className="asset-thumb">
                        <img src={asset.previewUrl} alt={`Asset ${index + 1}`} />
                      </div>
                      <div className="asset-meta">
                        <strong>Asset {index + 1}</strong>
                        <span>{asset.file.name}</span>
                      </div>
                      <button className="ghost-button asset-remove" type="button" onClick={() => removeAsset(asset.id)}>
                        Remove
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {errorMessage ? <p className="status-message error">{errorMessage}</p> : null}

          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Rendering video...' : 'Render video'}
          </button>
        </form>

        <aside className="preview-card">
          <div className="card-header">
            <div>
              <p className="card-kicker">Step 4</p>
              <h2>Preview export</h2>
            </div>
          </div>

          {videoUrl ? (
            <div className="preview-stack">
              <video className="video-preview" src={videoUrl} controls />
              <a className="download-link" href={videoUrl} target="_blank" rel="noreferrer">
                Open rendered video
              </a>
            </div>
          ) : (
            <div className="empty-preview">
              <p>Your processed video will appear here after rendering.</p>
            </div>
          )}
        </aside>
      </section>
    </main>
  )
}

const createAsset = (file: File): OverlayAsset => ({
  id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  file,
  previewUrl: URL.createObjectURL(file),
})

const rgbToHex = (red: number, green: number, blue: number): string =>
  `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`

export default App
