import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { ContentProvider } from './context/ContentContext.jsx';
import { CustomerProvider } from './context/CustomerContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ContentProvider>
        <CustomerProvider>
          <CartProvider><App /></CartProvider>
        </CustomerProvider>
      </ContentProvider>
    </BrowserRouter>
  </React.StrictMode>
);
