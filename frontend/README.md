# WhatsApp CRM Frontend

A modern React TypeScript frontend for the WhatsApp-Bitrix24 integration system. Built with React 18, TypeScript, Tailwind CSS, and Vite for optimal performance and developer experience.

## 🌟 Features

### Core Functionality
- **Authentication System**: Secure login/register with JWT tokens
- **Real-time Chat Interface**: Live WhatsApp conversations with Socket.io
- **Dashboard**: Overview of conversations, connections, and statistics
- **Setup Wizard**: Step-by-step setup for Bitrix24 and WhatsApp connections
- **Connection Management**: Monitor and manage WhatsApp and Bitrix24 connections

### UI/UX Features
- **Responsive Design**: Works seamlessly on desktop, tablet, and mobile
- **Modern Interface**: Clean, professional design with Tailwind CSS
- **Real-time Updates**: Live message status updates and notifications
- **Dark Mode Ready**: Prepared for future dark mode implementation
- **Accessibility**: WCAG compliant with keyboard navigation and screen reader support

## 🏗️ Architecture

### Tech Stack
- **React 18** - Modern React with hooks and concurrent features
- **TypeScript** - Type-safe development with excellent IDE support
- **Vite** - Lightning-fast build tool and development server
- **Tailwind CSS** - Utility-first CSS framework for rapid styling
- **React Router** - Declarative routing for single-page application
- **Socket.io Client** - Real-time bidirectional communication
- **Axios** - HTTP client for API requests
- **React Hot Toast** - Beautiful toast notifications
- **Lucide React** - Consistent and beautiful icons

### Project Structure
```
src/
├── components/          # Reusable UI components
│   ├── DashboardLayout.tsx
│   ├── ProtectedRoute.tsx
│   ├── ConnectionStatus.tsx
│   ├── QRCodeDisplay.tsx
│   ├── ConversationList.tsx
│   ├── ChatWindow.tsx
│   ├── MessageBubble.tsx
│   └── SetupWizard.tsx
├── contexts/           # React contexts for global state
│   └── AuthContext.tsx
├── pages/              # Page components
│   ├── LoginPage.tsx
│   ├── RegisterPage.tsx
│   ├── DashboardPage.tsx
│   ├── ConversationsPage.tsx
│   └── SetupPage.tsx
├── services/           # API and external service clients
│   ├── api.ts
│   └── socket.ts
├── types/              # TypeScript type definitions
│   └── api.ts
├── App.tsx            # Main application component
├── main.tsx           # Application entry point
└── index.css          # Global styles and Tailwind imports
```

## 🚀 Getting Started

### Prerequisites
- Node.js 18+ 
- npm or yarn
- Backend API server running

### Installation

1. **Clone and navigate to frontend directory**
   ```bash
   cd whatsapp-bitrix-integration/frontend
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment setup**
   ```bash
   cp .env.example .env
   ```
   
   Update the `.env` file with your configuration:
   ```env
   VITE_API_BASE_URL=http://localhost:3000
   VITE_SOCKET_URL=http://localhost:3000
   ```

4. **Start development server**
   ```bash
   npm start
   ```

5. **Open in browser**
   Navigate to `http://localhost:5173`

### Build for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## 📱 Key Components

### Authentication System
- **LoginPage**: Email/username + password authentication
- **RegisterPage**: New user registration with role selection
- **ProtectedRoute**: Route wrapper that ensures user authentication
- **AuthContext**: Global authentication state management

### Dashboard & Layout
- **DashboardLayout**: Main layout with sidebar navigation and header
- **DashboardPage**: Overview dashboard with stats and quick actions
- **ConnectionStatus**: Real-time status indicators for WhatsApp and Bitrix24

### Chat Interface
- **ConversationList**: Sidebar with conversations, search, and filters
- **ChatWindow**: Main chat interface with message display and input
- **MessageBubble**: Individual message component with status indicators

### Setup & Configuration
- **SetupWizard**: 3-step guided setup process
  - Step 1: Bitrix24 connection with credentials
  - Step 2: WhatsApp QR code scanning
  - Step 3: Test message sending
- **QRCodeDisplay**: WhatsApp QR code with auto-refresh and status

## 🔌 API Integration

### REST API Client
The `api.ts` service provides a comprehensive HTTP client with:
- **Automatic Authentication**: JWT token handling with refresh
- **Error Handling**: Centralized error processing with user feedback
- **Type Safety**: Full TypeScript support for all endpoints
- **Request Interceptors**: Token injection and request logging

### Real-time Communication
Socket.io client handles:
- **Message Updates**: Live incoming messages and status changes
- **Connection Events**: WhatsApp and Bitrix24 connection status
- **Typing Indicators**: Real-time typing status
- **Notifications**: System notifications and alerts

## 🎨 Styling & Theming

### Tailwind CSS Setup
- **Custom Color Palette**: Green primary theme matching WhatsApp
- **Component Classes**: Predefined classes for buttons, forms, cards
- **Responsive Utilities**: Mobile-first responsive design
- **Animation Library**: Custom animations and transitions

### Design System
- **Typography**: Inter font with consistent sizing scales
- **Spacing**: 8px grid system for consistent layouts
- **Colors**: Semantic color system with light/dark variants
- **Components**: Reusable UI components with consistent styling

## 🔒 Security Features

### Authentication
- **JWT Tokens**: Secure token-based authentication
- **Auto Refresh**: Automatic token refresh before expiration
- **Route Protection**: Role-based access control
- **Session Management**: Secure session handling

### Data Security
- **Input Validation**: Client-side validation with server verification
- **XSS Protection**: Sanitized user inputs and content
- **CSRF Protection**: Token-based request validation
- **Secure Headers**: Security headers for production deployment

## 📊 Performance Optimizations

### Build Optimizations
- **Code Splitting**: Automatic route-based code splitting
- **Tree Shaking**: Dead code elimination for smaller bundles
- **Asset Optimization**: Image and font optimization
- **Gzip Compression**: Compressed assets for faster loading

### Runtime Performance
- **Virtual Scrolling**: Efficient rendering of large message lists
- **Debounced Search**: Optimized search with request debouncing
- **Memoization**: React.memo and useMemo for expensive operations
- **Lazy Loading**: Lazy-loaded components and images

## 🧪 Development

### Available Scripts
```bash
npm start        # Start development server
npm run build    # Build for production
npm run preview  # Preview production build
npm run lint     # Run ESLint
npm run type-check # TypeScript type checking
```

### Development Tools
- **Hot Module Replacement**: Instant updates during development
- **TypeScript Integration**: Full IDE support with IntelliSense
- **ESLint Configuration**: Code quality and consistency enforcement
- **Prettier Integration**: Automatic code formatting

### Testing (Future Enhancement)
- **Unit Tests**: Component testing with React Testing Library
- **Integration Tests**: User flow testing with Cypress
- **Visual Testing**: Screenshot testing for UI consistency
- **Performance Testing**: Bundle size and runtime performance monitoring

## 🚀 Deployment

### Production Build
```bash
npm run build
```

### Environment Variables
Set the following for production:
```env
VITE_API_BASE_URL=https://your-api-domain.com
VITE_SOCKET_URL=https://your-api-domain.com
VITE_APP_NAME=WhatsApp CRM
```

### Deployment Options
- **Static Hosting**: Netlify, Vercel, GitHub Pages
- **CDN Deployment**: AWS CloudFront, Azure CDN
- **Docker Container**: Included Dockerfile for containerized deployment
- **Traditional Hosting**: Apache, Nginx with reverse proxy

## 🔧 Configuration

### Environment Variables
- `VITE_API_BASE_URL` - Backend API URL
- `VITE_SOCKET_URL` - Socket.io server URL
- `VITE_APP_NAME` - Application name
- `VITE_ENABLE_DEBUG_MODE` - Enable debug features

### Build Configuration
- **Vite Config**: Optimized for production builds
- **TypeScript Config**: Strict type checking enabled
- **Tailwind Config**: Custom theme and plugin configuration
- **ESLint Config**: React and TypeScript rules

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/new-feature`
3. Follow the existing code style and patterns
4. Add TypeScript types for all new components
5. Test your changes thoroughly
6. Commit with conventional commit messages
7. Submit a pull request

### Code Style Guidelines
- Use TypeScript for all new code
- Follow React hooks patterns
- Implement proper error handling
- Add JSDoc comments for complex functions
- Use semantic HTML and accessibility attributes

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](../LICENSE) file for details.

## 🔗 Related

- **Backend API**: Node.js/Express server with WhatsApp and Bitrix24 integration
- **Database**: MySQL with Sequelize ORM
- **Message Queue**: Redis with Bull for background processing
- **Real-time**: Socket.io for live updates

---

**Built with ❤️ for seamless WhatsApp CRM integration**