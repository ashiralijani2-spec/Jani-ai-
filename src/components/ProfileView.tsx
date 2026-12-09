import React, { useState } from 'react';
import { ArrowLeft, Lock, Upload, UserCheck } from 'lucide-react';
import { JaniProfile } from '../engine/janiSimulator';

interface ProfileViewProps {
  profile: JaniProfile;
  isLocked: boolean;
  onBack: () => void;
  onSaveProfile: (profile: JaniProfile, lockImmediately: boolean) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  isLocked,
  onBack,
  onSaveProfile
}) => {
  const [name, setName] = useState(profile.name);
  const [mobileNumber, setMobileNumber] = useState(profile.mobileNumber);
  const [photoDataUrl, setPhotoDataUrl] = useState(profile.photoDataUrl);
  const [error, setError] = useState('');

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (lockImmediately: boolean) => {
    if (!name.trim()) {
      setError('Enter your name. It acts as your local voice unlock password.');
      return;
    }
    setError('');
    onSaveProfile(
      {
        name: name.trim(),
        mobileNumber: mobileNumber.trim(),
        photoDataUrl
      },
      lockImmediately
    );
  };

  return (
    <div className="max-w-xl space-y-5">
      <div className="flex items-center gap-3 border-b border-cyan-500/25 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded border border-cyan-400/40 bg-cyan-950/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          HUD
        </button>
        <div>
          <h2 className="text-base font-bold tracking-wide text-cyan-300 font-display">
            COMMANDER PROFILE &amp; VOICE LOCK
          </h2>
          <p className="text-xs text-cyan-200/70">
            Stored locally · Verified via SpeechRecognizer with zero Gemini API calls
          </p>
        </div>
      </div>

      <div className="cyber-card cyber-chamfer-sm p-5 space-y-5">
        <div className="flex items-center gap-4">
          {photoDataUrl ? (
            <img
              src={photoDataUrl}
              alt="Profile"
              className="h-16 w-16 rounded border border-cyan-400/50 object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded border border-cyan-400/40 bg-cyan-950/60 font-mono text-lg font-bold text-cyan-300">
              {name ? name.slice(0, 2).toUpperCase() : 'JA'}
            </div>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-cyan-400/40 bg-cyan-950/40 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/40">
            <Upload className="h-3.5 w-3.5" />
            Optional Photo
            <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
          </label>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-cyan-200">
            Name (Voice Unlock Name / Password)
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Shahbaz"
            className="w-full rounded border border-cyan-500/30 bg-[#020813] px-3 py-2 text-sm text-cyan-100 placeholder:text-cyan-400/40 focus:border-cyan-300 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-cyan-200">Mobile Number</label>
          <input
            type="tel"
            value={mobileNumber}
            onChange={(e) => setMobileNumber(e.target.value)}
            placeholder="e.g. +92 300 0000000"
            className="w-full rounded border border-cyan-500/30 bg-[#020813] px-3 py-2 text-sm text-cyan-100 placeholder:text-cyan-400/40 focus:border-cyan-300 focus:outline-none"
          />
        </div>

        {error && <p className="text-xs font-medium text-rose-400">{error}</p>}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-1.5 rounded bg-cyan-400 px-4 py-2 text-xs font-bold text-[#020813] hover:bg-cyan-300 whitespace-nowrap"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Save Profile
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-1.5 rounded border border-cyan-400/50 bg-cyan-950/40 px-4 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/40 whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5" />
            Save &amp; Lock HUD ({isLocked ? 'Locked' : 'Test Lock'})
          </button>
        </div>
      </div>
    </div>
  );
};
