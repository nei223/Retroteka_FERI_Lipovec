import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import AuthPage from './pages/AuthPage'
import CollectionPage from './pages/CollectionPage'
import ItemPage from './pages/ItemPage'
import MyCollectionsPage from './pages/MyCollectionsPage'
import NotFoundPage from './pages/NotFoundPage'
import PublicCollectionPage from './pages/PublicCollectionPage'
import PublicCollectionsPage from './pages/PublicCollectionsPage'
import SearchPage from './pages/SearchPage'
import WishlistPage from './pages/WishlistPage'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<SearchPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/register" element={<AuthPage />} />
            <Route path="/public" element={<PublicCollectionsPage />} />
            <Route path="/public/:id" element={<PublicCollectionPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/collections" element={<MyCollectionsPage />} />
              <Route path="/wishlist" element={<WishlistPage />} />
              <Route path="/collections/:id" element={<CollectionPage />} />
              <Route path="/items/:id" element={<ItemPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
)
