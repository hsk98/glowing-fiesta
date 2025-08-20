/**
 * Mock implementation for Evolution API service
 * Provides realistic responses for testing
 */

export class MockEvolutionApiService {
  private instances: Map<string, any> = new Map();
  private messages: Map<string, any[]> = new Map();

  constructor() {
    // Setup default test instances
    this.instances.set('demo_main_instance', {
      instanceKey: 'demo_main_instance',
      status: 'connected',
      phoneNumber: '+1555123456',
      qrCode: null,
      connectedAt: new Date().toISOString()
    });

    this.instances.set('demo_support_instance', {
      instanceKey: 'demo_support_instance',
      status: 'disconnected',
      phoneNumber: '+1555123457',
      qrCode: 'data:image/png;base64,iVBORw0KGgoAAAANS...',
      connectedAt: null
    });
  }

  async sendMessage(params: {
    instanceKey: string;
    remoteJid: string;
    message: {
      text?: string;
      image?: string;
      document?: string;
    };
  }) {
    const { instanceKey, remoteJid, message } = params;

    // Simulate instance not found
    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    // Simulate disconnected instance
    const instance = this.instances.get(instanceKey);
    if (instance.status !== 'connected') {
      throw new Error(`Instance ${instanceKey} is not connected`);
    }

    // Generate mock message ID
    const messageId = `MSG_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Store message for retrieval
    if (!this.messages.has(instanceKey)) {
      this.messages.set(instanceKey, []);
    }

    const messageData = {
      id: messageId,
      instanceKey,
      remoteJid,
      message,
      status: 'sent',
      timestamp: new Date().toISOString()
    };

    this.messages.get(instanceKey)!.push(messageData);

    // Simulate different response times
    await new Promise(resolve => setTimeout(resolve, Math.random() * 100));

    return {
      success: true,
      messageId,
      status: 'sent',
      data: messageData
    };
  }

  async getInstance(instanceKey: string) {
    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    return {
      success: true,
      data: this.instances.get(instanceKey)
    };
  }

  async createInstance(params: {
    instanceKey: string;
    webhookUrl?: string;
    settings?: any;
  }) {
    const { instanceKey, webhookUrl, settings = {} } = params;

    if (this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} already exists`);
    }

    const instance = {
      instanceKey,
      status: 'disconnected',
      webhookUrl,
      settings,
      createdAt: new Date().toISOString(),
      qrCode: 'data:image/png;base64,iVBORw0KGgoAAAANS...'
    };

    this.instances.set(instanceKey, instance);

    return {
      success: true,
      data: instance
    };
  }

  async deleteInstance(instanceKey: string) {
    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    this.instances.delete(instanceKey);
    this.messages.delete(instanceKey);

    return {
      success: true,
      message: `Instance ${instanceKey} deleted successfully`
    };
  }

  async getMessages(params: {
    instanceKey: string;
    remoteJid?: string;
    limit?: number;
  }) {
    const { instanceKey, remoteJid, limit = 50 } = params;

    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    let messages = this.messages.get(instanceKey) || [];

    if (remoteJid) {
      messages = messages.filter(msg => msg.remoteJid === remoteJid);
    }

    // Sort by timestamp descending
    messages.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      success: true,
      data: messages.slice(0, limit)
    };
  }

  async connectInstance(instanceKey: string) {
    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    const instance = this.instances.get(instanceKey);
    instance.status = 'connecting';
    instance.qrCode = null;

    // Simulate connection delay
    setTimeout(() => {
      if (this.instances.has(instanceKey)) {
        const updatedInstance = this.instances.get(instanceKey);
        updatedInstance.status = 'connected';
        updatedInstance.connectedAt = new Date().toISOString();
        updatedInstance.phoneNumber = `+155512345${Math.floor(Math.random() * 10)}`;
      }
    }, 2000);

    return {
      success: true,
      message: 'Connection process started',
      data: instance
    };
  }

  async disconnectInstance(instanceKey: string) {
    if (!this.instances.has(instanceKey)) {
      throw new Error(`Instance ${instanceKey} not found`);
    }

    const instance = this.instances.get(instanceKey);
    instance.status = 'disconnected';
    instance.connectedAt = null;
    instance.phoneNumber = null;

    return {
      success: true,
      message: 'Instance disconnected successfully',
      data: instance
    };
  }

  // Test helper methods
  setInstanceStatus(instanceKey: string, status: string) {
    if (this.instances.has(instanceKey)) {
      this.instances.get(instanceKey).status = status;
    }
  }

  simulateIncomingMessage(params: {
    instanceKey: string;
    remoteJid: string;
    message: any;
    pushName?: string;
  }) {
    const { instanceKey, remoteJid, message, pushName } = params;

    return {
      instanceKey,
      data: {
        key: {
          remoteJid,
          fromMe: false,
          id: `MSG_${Date.now()}_INCOMING`
        },
        message,
        messageTimestamp: Math.floor(Date.now() / 1000),
        pushName: pushName || 'Test User'
      }
    };
  }

  simulateMessageStatus(params: {
    instanceKey: string;
    messageId: string;
    status: 'sent' | 'delivered' | 'read' | 'failed';
  }) {
    const { instanceKey, messageId, status } = params;

    return {
      instanceKey,
      data: {
        messageId,
        status,
        timestamp: Date.now()
      }
    };
  }

  // Reset all data (for test cleanup)
  reset() {
    this.instances.clear();
    this.messages.clear();
    
    // Reset to default state
    this.instances.set('demo_main_instance', {
      instanceKey: 'demo_main_instance',
      status: 'connected',
      phoneNumber: '+1555123456',
      qrCode: null,
      connectedAt: new Date().toISOString()
    });
  }
}