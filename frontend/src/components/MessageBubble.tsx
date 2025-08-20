/**
 * Message Bubble Component
 * Individual message display with status indicators
 */

import React from 'react';
import { formatDistanceToNow, format } from 'date-fns';
import { 
  User, 
  Check, 
  CheckCheck, 
  Clock, 
  AlertCircle,
  Download,
  Play,
  FileText,
  Image as ImageIcon
} from 'lucide-react';
import type { Message } from '@/types/api';
import clsx from 'clsx';

interface MessageBubbleProps {
  message: Message;
  showAvatar?: boolean;
  showTimestamp?: boolean;
  isGrouped?: boolean;
  className?: string;
}

export default function MessageBubble({
  message,
  showAvatar = true,
  showTimestamp = true,
  isGrouped = false,
  className = ''
}: MessageBubbleProps) {
  const isOutbound = message.direction === 'outbound';
  const isInbound = message.direction === 'inbound';

  const getStatusIcon = () => {
    if (isInbound) return null;
    
    switch (message.status) {
      case 'pending':
        return <Clock className="w-3 h-3 text-gray-400" />;
      case 'sent':
        return <Check className="w-3 h-3 text-gray-400" />;
      case 'delivered':
        return <CheckCheck className="w-3 h-3 text-gray-400" />;
      case 'read':
        return <CheckCheck className="w-3 h-3 text-blue-500" />;
      case 'failed':
        return <AlertCircle className="w-3 h-3 text-red-500" />;
      default:
        return null;
    }
  };

  const renderMessageContent = () => {
    switch (message.type) {
      case 'text':
        return (
          <div className="whitespace-pre-wrap break-words">
            {message.content}
          </div>
        );
      
      case 'image':
        return (
          <div className="space-y-2">
            {message.mediaUrl ? (
              <div className="relative group">
                <img
                  src={message.mediaUrl}
                  alt="Shared image"
                  className="max-w-sm rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => window.open(message.mediaUrl, '_blank')}
                />
                <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-10 rounded-lg transition-opacity" />
              </div>
            ) : (
              <div className="flex items-center space-x-2 p-3 bg-gray-100 rounded-lg">
                <ImageIcon className="w-5 h-5 text-gray-500" />
                <span className="text-sm text-gray-600">Image</span>
              </div>
            )}
            {message.content && (
              <div className="text-sm">{message.content}</div>
            )}
          </div>
        );
      
      case 'audio':
        return (
          <div className="flex items-center space-x-3 p-3 bg-gray-100 rounded-lg max-w-xs">
            <button className="flex-shrink-0 w-8 h-8 bg-green-500 rounded-full flex items-center justify-center hover:bg-green-600 transition-colors">
              <Play className="w-4 h-4 text-white" />
            </button>
            <div className="flex-1">
              <div className="text-sm font-medium text-gray-900">Audio Message</div>
              <div className="text-xs text-gray-500">
                {message.filename || 'audio.mp3'}
              </div>
            </div>
            {message.mediaUrl && (
              <button
                onClick={() => window.open(message.mediaUrl, '_blank')}
                className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      
      case 'video':
        return (
          <div className="space-y-2">
            {message.mediaUrl ? (
              <div className="relative group max-w-sm">
                <video
                  src={message.mediaUrl}
                  controls
                  className="w-full rounded-lg"
                  preload="metadata"
                >
                  Your browser does not support the video tag.
                </video>
              </div>
            ) : (
              <div className="flex items-center space-x-2 p-3 bg-gray-100 rounded-lg">
                <Play className="w-5 h-5 text-gray-500" />
                <span className="text-sm text-gray-600">Video</span>
              </div>
            )}
            {message.content && (
              <div className="text-sm">{message.content}</div>
            )}
          </div>
        );
      
      case 'document':
        return (
          <div className="flex items-center space-x-3 p-3 bg-gray-100 rounded-lg max-w-xs">
            <FileText className="w-6 h-6 text-gray-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-gray-900 truncate">
                {message.filename || 'Document'}
              </div>
              {message.content && (
                <div className="text-xs text-gray-500 truncate">
                  {message.content}
                </div>
              )}
            </div>
            {message.mediaUrl && (
              <button
                onClick={() => window.open(message.mediaUrl, '_blank')}
                className="flex-shrink-0 p-1 text-gray-400 hover:text-gray-600"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      
      default:
        return (
          <div className="text-sm text-gray-500 italic">
            Unsupported message type: {message.type}
          </div>
        );
    }
  };

  const bubbleClasses = clsx(
    'max-w-xs lg:max-w-md px-3 py-2 rounded-lg shadow-sm',
    isOutbound
      ? 'bg-green-600 text-white ml-auto'
      : 'bg-white text-gray-900 border border-gray-200',
    isGrouped && 'mt-1',
    !isGrouped && 'mt-3'
  );

  const containerClasses = clsx(
    'flex items-end space-x-2',
    isOutbound ? 'justify-end' : 'justify-start',
    className
  );

  return (
    <div className={containerClasses}>
      {/* Avatar for inbound messages */}
      {isInbound && showAvatar && !isGrouped && (
        <div className="flex-shrink-0 w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
          <User className="w-5 h-5 text-gray-600" />
        </div>
      )}
      
      {/* Spacer for grouped inbound messages */}
      {isInbound && isGrouped && <div className="w-8" />}

      {/* Message bubble */}
      <div className="flex flex-col">
        {/* Quoted message */}
        {message.quotedMessage && (
          <div className={clsx(
            'mb-2 p-2 rounded border-l-4 text-xs',
            isOutbound
              ? 'bg-green-500 border-green-300 text-green-100'
              : 'bg-gray-50 border-gray-300 text-gray-600'
          )}>
            <div className="font-medium mb-1">
              {message.quotedMessage.direction === 'outbound' ? 'You' : message.contact?.name || 'Contact'}
            </div>
            <div className="truncate">
              {message.quotedMessage.content}
            </div>
          </div>
        )}

        {/* Main message */}
        <div className={bubbleClasses}>
          {renderMessageContent()}
        </div>

        {/* Message info */}
        {showTimestamp && (
          <div className={clsx(
            'flex items-center space-x-1 mt-1 text-xs',
            isOutbound ? 'justify-end' : 'justify-start'
          )}>
            {/* Timestamp */}
            <span className="text-gray-500">
              {format(new Date(message.createdAt), 'HH:mm')}
            </span>
            
            {/* Status icon for outbound messages */}
            {isOutbound && getStatusIcon()}
            
            {/* Sent by info for outbound messages */}
            {isOutbound && message.sentByUserName && (
              <>
                <span className="text-gray-400">•</span>
                <span className="text-gray-500">
                  {message.sentByUserName}
                </span>
              </>
            )}
          </div>
        )}

        {/* Error message */}
        {message.status === 'failed' && (
          <div className="mt-1 text-xs text-red-600 flex items-center space-x-1">
            <AlertCircle className="w-3 h-3" />
            <span>Failed to send</span>
          </div>
        )}
      </div>
    </div>
  );
}