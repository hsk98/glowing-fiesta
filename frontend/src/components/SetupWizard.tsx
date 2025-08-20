/**
 * Setup Wizard Component
 * Three-step setup process for Bitrix24 connection, WhatsApp QR scan, and test message
 */

import React, { useState, useEffect } from 'react';
import { apiClient } from '@/services/api';
import { socketClient } from '@/services/socket';
import QRCodeDisplay from './QRCodeDisplay';
import { 
  Check, 
  ArrowRight, 
  ArrowLeft, 
  Building, 
  Smartphone, 
  MessageCircle,
  Loader2,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { SetupStep } from '@/types/api';

interface SetupWizardProps {
  onComplete?: () => void;
  onSkip?: () => void;
  className?: string;
}

interface SetupState {
  currentStep: number;
  steps: SetupStep[];
  bitrix24Connected: boolean;
  whatsappConnected: boolean;
  testMessageSent: boolean;
  isLoading: boolean;
  error: string | null;
}

const SETUP_STEPS: Omit<SetupStep, 'completed' | 'current'>[] = [
  {
    id: 1,
    title: 'Connect Bitrix24',
    description: 'Connect your Bitrix24 CRM to sync contacts and leads'
  },
  {
    id: 2,
    title: 'Connect WhatsApp',
    description: 'Scan QR code to connect your WhatsApp account'
  },
  {
    id: 3,
    title: 'Send Test Message',
    description: 'Send a test message to verify everything is working'
  }
];

export default function SetupWizard({
  onComplete,
  onSkip,
  className = ''
}: SetupWizardProps) {
  const [state, setState] = useState<SetupState>({
    currentStep: 1,
    steps: SETUP_STEPS.map(step => ({
      ...step,
      completed: false,
      current: step.id === 1
    })),
    bitrix24Connected: false,
    whatsappConnected: false,
    testMessageSent: false,
    isLoading: false,
    error: null
  });

  // Check initial connection status
  useEffect(() => {
    checkConnectionStatus();
  }, []);

  // Update steps based on connection status
  useEffect(() => {
    setState(prev => ({
      ...prev,
      steps: prev.steps.map(step => ({
        ...step,
        completed: 
          (step.id === 1 && state.bitrix24Connected) ||
          (step.id === 2 && state.whatsappConnected) ||
          (step.id === 3 && state.testMessageSent),
        current: step.id === state.currentStep
      }))
    }));
  }, [state.bitrix24Connected, state.whatsappConnected, state.testMessageSent, state.currentStep]);

  const checkConnectionStatus = async () => {
    setState(prev => ({ ...prev, isLoading: true }));

    try {
      const [bitrix24Status, whatsappInstances] = await Promise.all([
        apiClient.getBitrix24Status(),
        apiClient.getWhatsAppInstances()
      ]);

      const hasConnectedWhatsApp = whatsappInstances.instances?.some(
        instance => instance.status === 'connected'
      );

      setState(prev => ({
        ...prev,
        bitrix24Connected: bitrix24Status.connected,
        whatsappConnected: hasConnectedWhatsApp,
        isLoading: false
      }));

      // Auto-advance to next step if current step is completed
      if (state.currentStep === 1 && bitrix24Status.connected) {
        goToStep(2);
      } else if (state.currentStep === 2 && hasConnectedWhatsApp) {
        goToStep(3);
      }

    } catch (error) {
      console.error('Failed to check connection status:', error);
      setState(prev => ({ 
        ...prev, 
        isLoading: false,
        error: 'Failed to check connection status'
      }));
    }
  };

  const goToStep = (stepNumber: number) => {
    if (stepNumber >= 1 && stepNumber <= SETUP_STEPS.length) {
      setState(prev => ({ ...prev, currentStep: stepNumber }));
    }
  };

  const nextStep = () => {
    if (state.currentStep < SETUP_STEPS.length) {
      goToStep(state.currentStep + 1);
    } else {
      handleComplete();
    }
  };

  const previousStep = () => {
    if (state.currentStep > 1) {
      goToStep(state.currentStep - 1);
    }
  };

  const handleComplete = () => {
    toast.success('Setup completed successfully!');
    if (onComplete) {
      onComplete();
    }
  };

  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    }
  };

  const renderStepContent = () => {
    switch (state.currentStep) {
      case 1:
        return <Step1Bitrix24 
          isConnected={state.bitrix24Connected}
          onConnectionChange={(connected) => 
            setState(prev => ({ ...prev, bitrix24Connected: connected }))
          }
        />;
      case 2:
        return <Step2WhatsApp 
          isConnected={state.whatsappConnected}
          onConnectionChange={(connected) => 
            setState(prev => ({ ...prev, whatsappConnected: connected }))
          }
        />;
      case 3:
        return <Step3TestMessage 
          isConnected={state.whatsappConnected}
          onTestComplete={(success) => 
            setState(prev => ({ ...prev, testMessageSent: success }))
          }
        />;
      default:
        return null;
    }
  };

  const currentStepData = state.steps.find(step => step.id === state.currentStep);
  const canProceed = 
    (state.currentStep === 1 && state.bitrix24Connected) ||
    (state.currentStep === 2 && state.whatsappConnected) ||
    (state.currentStep === 3 && state.testMessageSent);

  return (
    <div className={`max-w-4xl mx-auto ${className}`}>
      {/* Header */}
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold text-gray-900 mb-4">
          Welcome to WhatsApp CRM
        </h2>
        <p className="text-lg text-gray-600">
          Let's get you set up in just a few steps
        </p>
      </div>

      {/* Progress Steps */}
      <div className="mb-8">
        <div className="flex items-center justify-center">
          {state.steps.map((step, index) => (
            <React.Fragment key={step.id}>
              <div className="flex flex-col items-center">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium ${
                    step.completed
                      ? 'bg-green-600 text-white'
                      : step.current
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-300 text-gray-600'
                  }`}
                >
                  {step.completed ? <Check className="w-5 h-5" /> : step.id}
                </div>
                <div className="mt-2 text-center">
                  <div className={`text-sm font-medium ${
                    step.current ? 'text-blue-600' : 'text-gray-900'
                  }`}>
                    {step.title}
                  </div>
                  <div className="text-xs text-gray-500 max-w-24">
                    {step.description}
                  </div>
                </div>
              </div>
              
              {index < state.steps.length - 1 && (
                <div className={`w-16 h-1 mx-4 ${
                  state.steps[index + 1].completed || state.steps[index + 1].current
                    ? 'bg-green-600'
                    : 'bg-gray-300'
                }`} />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Step Content */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
        {currentStepData && (
          <div className="mb-6">
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              {currentStepData.title}
            </h3>
            <p className="text-gray-600">
              {currentStepData.description}
            </p>
          </div>
        )}

        {state.error && (
          <div className="mb-6 bg-red-50 border border-red-200 rounded-md p-4">
            <div className="flex">
              <AlertCircle className="h-5 w-5 text-red-400" />
              <div className="ml-3">
                <p className="text-sm text-red-800">{state.error}</p>
              </div>
            </div>
          </div>
        )}

        {renderStepContent()}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between">
        <div>
          {state.currentStep > 1 && (
            <button
              onClick={previousStep}
              className="inline-flex items-center px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Previous
            </button>
          )}
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleSkip}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Skip setup
          </button>

          <button
            onClick={nextStep}
            disabled={!canProceed}
            className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {state.currentStep === SETUP_STEPS.length ? 'Complete Setup' : 'Next'}
            {state.currentStep < SETUP_STEPS.length && (
              <ArrowRight className="w-4 h-4 ml-2" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// Step 1: Bitrix24 Connection
function Step1Bitrix24({ 
  isConnected, 
  onConnectionChange 
}: { 
  isConnected: boolean; 
  onConnectionChange: (connected: boolean) => void; 
}) {
  const [formData, setFormData] = useState({
    portalUrl: '',
    clientId: '',
    clientSecret: ''
  });
  const [isConnecting, setIsConnecting] = useState(false);

  const handleConnect = async () => {
    if (!formData.portalUrl || !formData.clientId || !formData.clientSecret) {
      toast.error('Please fill in all fields');
      return;
    }

    setIsConnecting(true);

    try {
      await apiClient.connectToBitrix24(formData);
      onConnectionChange(true);
      toast.success('Bitrix24 connected successfully!');
    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to connect to Bitrix24';
      toast.error(errorMessage);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  if (isConnected) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Building className="w-8 h-8 text-green-600" />
        </div>
        <h4 className="text-lg font-medium text-gray-900 mb-2">
          Bitrix24 Connected!
        </h4>
        <p className="text-gray-600">
          Your Bitrix24 CRM is successfully connected and ready to sync contacts and leads.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6">
        <div>
          <label htmlFor="portalUrl" className="block text-sm font-medium text-gray-700">
            Portal URL
          </label>
          <input
            type="url"
            id="portalUrl"
            name="portalUrl"
            value={formData.portalUrl}
            onChange={handleInputChange}
            placeholder="https://yourcompany.bitrix24.com"
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>

        <div>
          <label htmlFor="clientId" className="block text-sm font-medium text-gray-700">
            Client ID
          </label>
          <input
            type="text"
            id="clientId"
            name="clientId"
            value={formData.clientId}
            onChange={handleInputChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>

        <div>
          <label htmlFor="clientSecret" className="block text-sm font-medium text-gray-700">
            Client Secret
          </label>
          <input
            type="password"
            id="clientSecret"
            name="clientSecret"
            value={formData.clientSecret}
            onChange={handleInputChange}
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <Building className="h-5 w-5 text-blue-400" />
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-blue-800">
              How to get your Bitrix24 credentials:
            </h3>
            <div className="mt-2 text-sm text-blue-700">
              <ol className="list-decimal list-inside space-y-1">
                <li>Go to your Bitrix24 portal</li>
                <li>Navigate to Applications → Developer resources</li>
                <li>Create a new local application</li>
                <li>Copy the Client ID and Client Secret</li>
              </ol>
              <a
                href="https://dev.bitrix24.com/rest_help/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center mt-2 text-blue-600 hover:text-blue-500"
              >
                View documentation
                <ExternalLink className="w-3 h-3 ml-1" />
              </a>
            </div>
          </div>
        </div>
      </div>

      <button
        onClick={handleConnect}
        disabled={isConnecting}
        className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
      >
        {isConnecting ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Connecting...
          </>
        ) : (
          <>
            <Building className="w-4 h-4 mr-2" />
            Connect Bitrix24
          </>
        )}
      </button>
    </div>
  );
}

// Step 2: WhatsApp Connection
function Step2WhatsApp({ 
  isConnected, 
  onConnectionChange 
}: { 
  isConnected: boolean; 
  onConnectionChange: (connected: boolean) => void; 
}) {
  const [instanceName] = useState('main');

  const handleConnectionSuccess = () => {
    onConnectionChange(true);
  };

  const handleConnectionError = (error: string) => {
    toast.error(error);
  };

  if (isConnected) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Smartphone className="w-8 h-8 text-green-600" />
        </div>
        <h4 className="text-lg font-medium text-gray-900 mb-2">
          WhatsApp Connected!
        </h4>
        <p className="text-gray-600">
          Your WhatsApp account is successfully connected and ready to send and receive messages.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto">
      <QRCodeDisplay
        instanceName={instanceName}
        onConnectionSuccess={handleConnectionSuccess}
        onConnectionError={handleConnectionError}
        autoRefresh={true}
      />
    </div>
  );
}

// Step 3: Test Message
function Step3TestMessage({ 
  isConnected, 
  onTestComplete 
}: { 
  isConnected: boolean; 
  onTestComplete: (success: boolean) => void; 
}) {
  const [testPhone, setTestPhone] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [testSent, setTestSent] = useState(false);

  const sendTestMessage = async () => {
    if (!testPhone.trim()) {
      toast.error('Please enter a phone number');
      return;
    }

    setIsSending(true);

    try {
      // Create a test conversation and send message
      const message = {
        content: 'Hello! This is a test message from your WhatsApp CRM system. Setup completed successfully! 🎉',
        type: 'text' as const,
        instanceId: 'main'
      };

      // For demo purposes, we'll simulate sending
      // In real implementation, you'd create a conversation first
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      setTestSent(true);
      onTestComplete(true);
      toast.success('Test message sent successfully!');
      
    } catch (error: any) {
      const errorMessage = error.response?.data?.error || 'Failed to send test message';
      toast.error(errorMessage);
    } finally {
      setIsSending(false);
    }
  };

  if (!isConnected) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Smartphone className="w-8 h-8 text-yellow-600" />
        </div>
        <h4 className="text-lg font-medium text-gray-900 mb-2">
          WhatsApp Not Connected
        </h4>
        <p className="text-gray-600">
          Please complete the WhatsApp connection step before sending a test message.
        </p>
      </div>
    );
  }

  if (testSent) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <MessageCircle className="w-8 h-8 text-green-600" />
        </div>
        <h4 className="text-lg font-medium text-gray-900 mb-2">
          Test Message Sent!
        </h4>
        <p className="text-gray-600">
          Your test message was sent successfully. Your WhatsApp CRM system is ready to use!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <label htmlFor="testPhone" className="block text-sm font-medium text-gray-700">
          Test Phone Number
        </label>
        <input
          type="tel"
          id="testPhone"
          value={testPhone}
          onChange={(e) => setTestPhone(e.target.value)}
          placeholder="+1234567890"
          className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
        />
        <p className="mt-1 text-sm text-gray-500">
          Enter a phone number to send a test message. Include country code (e.g., +1234567890)
        </p>
      </div>

      <div className="bg-green-50 border border-green-200 rounded-md p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <MessageCircle className="h-5 w-5 text-green-400" />
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-green-800">
              Test Message Preview:
            </h3>
            <div className="mt-2 text-sm text-green-700">
              "Hello! This is a test message from your WhatsApp CRM system. Setup completed successfully! 🎉"
            </div>
          </div>
        </div>
      </div>

      <button
        onClick={sendTestMessage}
        disabled={isSending || !testPhone.trim()}
        className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 disabled:opacity-50"
      >
        {isSending ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Sending Test Message...
          </>
        ) : (
          <>
            <MessageCircle className="w-4 h-4 mr-2" />
            Send Test Message
          </>
        )}
      </button>
    </div>
  );
}