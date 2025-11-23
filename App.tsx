import React from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { NotesProvider } from './store/NotesContext';
import { Layout } from './components/Layout';
import { Feed } from './pages/Feed';
import { TodoList } from './pages/TodoList';
import { SearchResults } from './pages/SearchResults';
import { Settings } from './pages/Settings';

function App() {
  return (
    <NotesProvider>
      <Router>
        <Layout>
          <Routes>
            <Route path="/" element={<Feed />} />
            <Route path="/todos" element={<TodoList />} />
            <Route path="/search" element={<SearchResults />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </Router>
    </NotesProvider>
  );
}

export default App;
