import { Component } from 'react'

// Beklenmeyen render veya tembel yükleme (lazy chunk) hatalarında ham hata yığını
// yerine sade, kullanıcı dostu bir kurtarma ekranı gösterir.
export default class PageErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('Sayfa çizim hatası:', error)
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-5 py-6 text-sm text-red-900"
        >
          <h2 className="font-semibold">Bu görünüm yüklenemedi</h2>
          <p className="mt-1 text-red-800">
            Geçici bir sorun oluştu. Verilerin güvende; görünümü yeniden yükleyebilirsin.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-4 min-h-11 rounded-lg bg-forest-800 px-4 text-sm font-medium text-white hover:bg-forest-900"
          >
            Yeniden Dene
          </button>
        </section>
      )
    }
    return this.props.children
  }
}
