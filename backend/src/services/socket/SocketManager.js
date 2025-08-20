/**
 * Socket.io Manager for Real-time Communication
 * Handles authentication, room management, and real-time events
 */

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { createLogger } = require('../../utils/Logger');

class SocketManager {
  constructor(options = {}) {
    this.config = options.config || {};
    this.logger = options.logger || createLogger();
    this.server = options.server;
    this.db = options.db;
    
    this.io = null;
    this.connectedUsers = new Map(); // userId -> Set of socketIds
    this.userWorkspaces = new Map(); // userId -> workspaceId
    this.typingUsers = new Map(); // conversationId -> Set of userIds
    
    this.logger.info('🔌 SocketManager initialized');
  }

  /**
   * Initialize Socket.io server
   */
  initialize() {
    try {
      this.io = new Server(this.server, {
        cors: {
          origin: this.config.api?.cors?.origin || '*',
          methods: ['GET', 'POST'],
          credentials: true
        },
        transports: ['websocket', 'polling'],
        pingTimeout: 60000,
        pingInterval: 25000
      });

      // Authentication middleware
      this.io.use(this.authenticateSocket.bind(this));

      // Connection handling
      this.io.on('connection', this.handleConnection.bind(this));

      this.logger.info('✅ Socket.io server initialized');
    } catch (error) {
      this.logger.error('❌ Failed to initialize Socket.io server:', error);
      throw error;
    }
  }

  /**
   * Socket authentication middleware
   */
  async authenticateSocket(socket, next) {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      
      if (!token) {
        throw new Error('Authentication token required');
      }

      // Verify JWT token
      const decoded = jwt.verify(token, this.config.security?.jwtSecret);
      
      // Get user from database
      const user = await this.db.User.findByPk(decoded.userId, {
        include: [{ 
          model: this.db.Workspace, 
          as: 'workspaces',
          through: { attributes: [] }
        }]
      });

      if (!user) {
        throw new Error('User not found');
      }

      // Attach user data to socket
      socket.userId = user.id;
      socket.user = user;
      socket.workspaceId = user.workspaces[0]?.id; // Default to first workspace

      this.logger.debug('Socket authenticated:', {
        socketId: socket.id,
        userId: user.id,
        username: user.username,
        workspaceId: socket.workspaceId
      });

      next();
    } catch (error) {
      this.logger.warn('Socket authentication failed:', {
        socketId: socket.id,
        error: error.message
      });
      next(new Error('Authentication failed'));
    }
  }

  /**
   * Handle new socket connection
   */
  handleConnection(socket) {
    const userId = socket.userId;
    const workspaceId = socket.workspaceId;

    this.logger.info('User connected:', {
      socketId: socket.id,
      userId,
      workspaceId
    });

    // Track connected user
    this.addConnectedUser(userId, socket.id);
    this.userWorkspaces.set(userId, workspaceId);

    // Join workspace room
    if (workspaceId) {
      socket.join(`workspace:${workspaceId}`);
      this.logger.debug(`Socket ${socket.id} joined workspace:${workspaceId}`);
    }

    // Join user's personal room
    socket.join(`user:${userId}`);

    // Emit user online status to workspace
    this.emitToWorkspace(workspaceId, 'user:online', {
      userId,
      timestamp: new Date().toISOString()
    });

    // Register event handlers
    this.registerEventHandlers(socket);

    // Handle disconnection
    socket.on('disconnect', () => this.handleDisconnection(socket));
  }

  /**
   * Register socket event handlers
   */
  registerEventHandlers(socket) {
    const userId = socket.userId;
    const workspaceId = socket.workspaceId;

    // Join conversation room
    socket.on('conversation:join', async (data) => {
      try {
        const { conversationId } = data;
        
        // Verify user has access to conversation
        const conversation = await this.db.Conversation.findOne({
          where: { 
            id: conversationId,
            workspaceId 
          }
        });

        if (!conversation) {
          socket.emit('error', { message: 'Conversation not found or access denied' });
          return;
        }

        // Leave previous conversation rooms
        const rooms = Array.from(socket.rooms);
        rooms.forEach(room => {
          if (room.startsWith('conversation:')) {
            socket.leave(room);
          }
        });

        // Join new conversation room
        socket.join(`conversation:${conversationId}`);
        
        this.logger.debug('User joined conversation:', {
          userId,
          conversationId,
          socketId: socket.id
        });

        socket.emit('conversation:joined', { conversationId });
      } catch (error) {
        this.logger.error('Error joining conversation:', error);
        socket.emit('error', { message: 'Failed to join conversation' });
      }
    });

    // Leave conversation room
    socket.on('conversation:leave', (data) => {
      const { conversationId } = data;
      socket.leave(`conversation:${conversationId}`);
      
      this.logger.debug('User left conversation:', {
        userId,
        conversationId,
        socketId: socket.id
      });

      socket.emit('conversation:left', { conversationId });
    });

    // Typing indicators
    socket.on('typing:start', (data) => {
      this.handleTypingStart(socket, data);
    });

    socket.on('typing:stop', (data) => {
      this.handleTypingStop(socket, data);
    });

    // Message events
    socket.on('message:send', async (data) => {
      await this.handleMessageSend(socket, data);
    });

    // Connection status request
    socket.on('connection:status:request', () => {
      this.sendConnectionStatus(socket);
    });

    // Workspace switch
    socket.on('workspace:switch', async (data) => {
      await this.handleWorkspaceSwitch(socket, data);
    });

    // Ping/Pong for connection health
    socket.on('ping', () => {
      socket.emit('pong', { timestamp: Date.now() });
    });
  }

  /**
   * Handle socket disconnection
   */
  handleDisconnection(socket) {
    const userId = socket.userId;
    const workspaceId = socket.workspaceId;

    this.logger.info('User disconnected:', {
      socketId: socket.id,
      userId,
      workspaceId
    });

    // Remove from connected users
    this.removeConnectedUser(userId, socket.id);

    // Stop any typing indicators
    this.clearUserTyping(userId);

    // Emit user offline status if no more connections
    if (!this.isUserConnected(userId)) {
      this.emitToWorkspace(workspaceId, 'user:offline', {
        userId,
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Handle typing start
   */
  handleTypingStart(socket, data) {
    const { conversationId } = data;
    const userId = socket.userId;

    if (!conversationId) {
      socket.emit('error', { message: 'conversationId required for typing' });
      return;
    }

    // Add user to typing set
    if (!this.typingUsers.has(conversationId)) {
      this.typingUsers.set(conversationId, new Set());
    }
    this.typingUsers.get(conversationId).add(userId);

    // Emit to conversation room (excluding sender)
    socket.to(`conversation:${conversationId}`).emit('typing:start', {
      conversationId,
      userId,
      timestamp: new Date().toISOString()
    });

    this.logger.debug('Typing started:', { userId, conversationId });

    // Auto-stop typing after 3 seconds
    setTimeout(() => {
      this.handleTypingStop(socket, data);
    }, 3000);
  }

  /**
   * Handle typing stop
   */
  handleTypingStop(socket, data) {
    const { conversationId } = data;
    const userId = socket.userId;

    if (!conversationId) return;

    // Remove user from typing set
    if (this.typingUsers.has(conversationId)) {
      this.typingUsers.get(conversationId).delete(userId);
      
      if (this.typingUsers.get(conversationId).size === 0) {
        this.typingUsers.delete(conversationId);
      }
    }

    // Emit to conversation room (excluding sender)
    socket.to(`conversation:${conversationId}`).emit('typing:stop', {
      conversationId,
      userId,
      timestamp: new Date().toISOString()
    });

    this.logger.debug('Typing stopped:', { userId, conversationId });
  }

  /**
   * Handle message send from client
   */
  async handleMessageSend(socket, data) {
    try {
      const { conversationId, content, type = 'text', metadata = {} } = data;
      const userId = socket.userId;
      const workspaceId = socket.workspaceId;

      if (!conversationId || !content) {
        socket.emit('error', { message: 'conversationId and content are required' });
        return;
      }

      // Verify conversation access
      const conversation = await this.db.Conversation.findOne({
        where: { id: conversationId, workspaceId }
      });

      if (!conversation) {
        socket.emit('error', { message: 'Conversation not found or access denied' });
        return;
      }

      // Create message in database
      const message = await this.db.Message.create({
        conversationId,
        content,
        type,
        direction: 'outbound',
        status: 'sending',
        metadata,
        createdBy: userId
      });

      // Emit message confirmation to sender
      socket.emit('message:sent', {
        tempId: data.tempId,
        messageId: message.id,
        timestamp: message.createdAt
      });

      // Emit new message to conversation room
      this.emitToConversation(conversationId, 'message:new', {
        id: message.id,
        conversationId,
        content,
        type,
        direction: 'outbound',
        status: 'sending',
        metadata,
        createdAt: message.createdAt,
        createdBy: userId
      });

      this.logger.debug('Message sent via socket:', {
        messageId: message.id,
        conversationId,
        userId,
        content: content.substring(0, 50) + '...'
      });

    } catch (error) {
      this.logger.error('Error handling message send:', error);
      socket.emit('error', { 
        message: 'Failed to send message',
        tempId: data.tempId 
      });
    }
  }

  /**
   * Handle workspace switch
   */
  async handleWorkspaceSwitch(socket, data) {
    try {
      const { workspaceId } = data;
      const userId = socket.userId;

      // Verify user has access to workspace
      const workspace = await this.db.Workspace.findOne({
        where: { id: workspaceId },
        include: [{
          model: this.db.User,
          as: 'users',
          where: { id: userId },
          through: { attributes: [] }
        }]
      });

      if (!workspace) {
        socket.emit('error', { message: 'Workspace not found or access denied' });
        return;
      }

      // Leave old workspace room
      const oldWorkspaceId = socket.workspaceId;
      if (oldWorkspaceId) {
        socket.leave(`workspace:${oldWorkspaceId}`);
      }

      // Join new workspace room
      socket.join(`workspace:${workspaceId}`);
      socket.workspaceId = workspaceId;
      this.userWorkspaces.set(userId, workspaceId);

      socket.emit('workspace:switched', { workspaceId });

      this.logger.debug('User switched workspace:', {
        userId,
        oldWorkspaceId,
        newWorkspaceId: workspaceId
      });

    } catch (error) {
      this.logger.error('Error switching workspace:', error);
      socket.emit('error', { message: 'Failed to switch workspace' });
    }
  }

  /**
   * Send connection status to socket
   */
  async sendConnectionStatus(socket) {
    try {
      const workspaceId = socket.workspaceId;
      
      // Get WhatsApp instances for workspace
      const whatsappInstances = await this.db.WhatsAppInstance.findAll({
        where: { workspaceId }
      });

      // Get Bitrix24 connections for workspace
      const bitrix24Connections = await this.db.Bitrix24Connection.findAll({
        where: { workspaceId }
      });

      const status = {
        whatsapp: whatsappInstances.map(instance => ({
          id: instance.id,
          name: instance.name,
          status: instance.status,
          lastSeen: instance.lastSeen
        })),
        bitrix24: bitrix24Connections.map(connection => ({
          id: connection.id,
          domain: connection.domain,
          status: connection.status,
          lastSync: connection.lastSync
        }))
      };

      socket.emit('connection:status', status);
    } catch (error) {
      this.logger.error('Error sending connection status:', error);
      socket.emit('error', { message: 'Failed to get connection status' });
    }
  }

  /**
   * Emit event to specific conversation
   */
  emitToConversation(conversationId, event, data) {
    this.io.to(`conversation:${conversationId}`).emit(event, data);
  }

  /**
   * Emit event to specific workspace
   */
  emitToWorkspace(workspaceId, event, data) {
    if (workspaceId) {
      this.io.to(`workspace:${workspaceId}`).emit(event, data);
    }
  }

  /**
   * Emit event to specific user
   */
  emitToUser(userId, event, data) {
    this.io.to(`user:${userId}`).emit(event, data);
  }

  /**
   * Broadcast message to conversation
   */
  broadcastMessage(message) {
    this.emitToConversation(message.conversationId, 'message:new', {
      id: message.id,
      conversationId: message.conversationId,
      content: message.content,
      type: message.type,
      direction: message.direction,
      status: message.status,
      metadata: message.metadata,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt
    });
  }

  /**
   * Broadcast message status update
   */
  broadcastMessageStatus(messageId, status, conversationId) {
    this.emitToConversation(conversationId, 'message:status', {
      messageId,
      status,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Broadcast connection status change
   */
  broadcastConnectionStatus(workspaceId, service, status) {
    this.emitToWorkspace(workspaceId, 'connection:status:change', {
      service,
      status,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * User management helpers
   */
  addConnectedUser(userId, socketId) {
    if (!this.connectedUsers.has(userId)) {
      this.connectedUsers.set(userId, new Set());
    }
    this.connectedUsers.get(userId).add(socketId);
  }

  removeConnectedUser(userId, socketId) {
    if (this.connectedUsers.has(userId)) {
      this.connectedUsers.get(userId).delete(socketId);
      if (this.connectedUsers.get(userId).size === 0) {
        this.connectedUsers.delete(userId);
        this.userWorkspaces.delete(userId);
      }
    }
  }

  isUserConnected(userId) {
    return this.connectedUsers.has(userId) && this.connectedUsers.get(userId).size > 0;
  }

  clearUserTyping(userId) {
    for (const [conversationId, typingSet] of this.typingUsers.entries()) {
      if (typingSet.has(userId)) {
        typingSet.delete(userId);
        
        // Emit typing stop to conversation
        this.emitToConversation(conversationId, 'typing:stop', {
          conversationId,
          userId,
          timestamp: new Date().toISOString()
        });

        if (typingSet.size === 0) {
          this.typingUsers.delete(conversationId);
        }
      }
    }
  }

  /**
   * Get connected users count
   */
  getConnectedUsersCount() {
    return this.connectedUsers.size;
  }

  /**
   * Get socket statistics
   */
  getStats() {
    return {
      connectedUsers: this.connectedUsers.size,
      totalSockets: this.io?.engine?.clientsCount || 0,
      workspaces: this.userWorkspaces.size,
      activeTyping: this.typingUsers.size
    };
  }

  /**
   * Shutdown socket server
   */
  async shutdown() {
    this.logger.info('🛑 Shutting down Socket.io server...');
    
    if (this.io) {
      // Disconnect all sockets
      this.io.disconnectSockets();
      
      // Close server
      this.io.close();
    }

    // Clear data structures
    this.connectedUsers.clear();
    this.userWorkspaces.clear();
    this.typingUsers.clear();

    this.logger.info('✅ Socket.io server shutdown complete');
  }
}

module.exports = SocketManager;