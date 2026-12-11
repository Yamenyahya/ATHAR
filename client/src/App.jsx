import { Route, Routes } from 'react-router-dom';
import AssistantWidget from './components/AssistantWidget.jsx';
import Footer from './components/Footer.jsx';
import Navbar from './components/Navbar.jsx';
import RequireRole from './components/RequireRole.jsx';
import AboutPage from './pages/AboutPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import DiscoverPage from './pages/DiscoverPage.jsx';
import JoinFormPage from './pages/JoinFormPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyActivitiesPage from './pages/MyActivitiesPage.jsx';
import NgoActivityPage from './pages/NgoActivityPage.jsx';
import NgoDashboardPage from './pages/NgoDashboardPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import OpportunityDetailPage from './pages/OpportunityDetailPage.jsx';
import PostActivityPage from './pages/PostActivityPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';

export default function App() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to main content</a>
      <Navbar />
      <main id="main" className="container py-4">
        <Routes>
          <Route path="/" element={<DiscoverPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/opportunities/:id" element={<OpportunityDetailPage />} />
          <Route path="/opportunities/:id/join" element={<JoinFormPage />} />
          <Route path="/my-activities" element={<RequireRole roles={['volunteer']}><MyActivitiesPage /></RequireRole>} />
          <Route path="/profile" element={<RequireRole roles={['volunteer']}><ProfilePage /></RequireRole>} />
          <Route path="/ngo" element={<RequireRole roles={['ngo']}><NgoDashboardPage /></RequireRole>} />
          <Route path="/ngo/activities/:id" element={<RequireRole roles={['ngo']}><NgoActivityPage /></RequireRole>} />
          <Route path="/post" element={<RequireRole roles={['ngo']}><PostActivityPage /></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={['admin']}><AdminPage /></RequireRole>} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <Footer />
      <AssistantWidget />
    </>
  );
}
