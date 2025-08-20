/**
 * Setup Page Component
 * Wraps the SetupWizard component
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import SetupWizard from '@/components/SetupWizard';

export default function SetupPage() {
  const navigate = useNavigate();

  const handleSetupComplete = () => {
    navigate('/dashboard');
  };

  const handleSetupSkip = () => {
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <SetupWizard
          onComplete={handleSetupComplete}
          onSkip={handleSetupSkip}
        />
      </div>
    </div>
  );
}