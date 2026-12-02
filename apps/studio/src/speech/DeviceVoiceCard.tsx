/**
 * Settings › Voices › This device's voice (spec 06 section 2.1): the on-device English voices,
 * en-GB first, to choose the one Spoken steps and Read it to me speak in, with a sample to hear.
 * Kept on the device (`deviceVoiceSetting`), as the voices are the device's; online voices are
 * never offered, so no words leave the device to be spoken. The speech package loads only when
 * this card shows.
 */
import type * as Speech from '@storystage/speech';
import { Button, Icon, useThemeStyle } from '@storystage/ui';
import { useEffect, useRef, useState } from 'react';
import {
  Button as AriaButton,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from 'react-aria-components';
import { words } from '../strings.ts';
import { useDeviceVoiceSetting } from './deviceVoiceSetting.ts';

/** How long to wait for the browser's voices before saying there are none (they can come late). */
const VOICES_WAIT_MS = 1500;

export function DeviceVoiceCard() {
  const themeStyle = useThemeStyle();
  const [chosen, choose] = useDeviceVoiceSetting();
  const [speech, setSpeech] = useState<typeof Speech | null>(null);
  const [voices, setVoices] = useState<readonly SpeechSynthesisVoice[]>([]);
  const [waited, setWaited] = useState(false);
  const stopSample = useRef<(() => void) | null>(null);
  const synth = globalThis.speechSynthesis as SpeechSynthesis | undefined;

  useEffect(() => {
    if (!synth) return;
    let live = true;
    void import('@storystage/speech').then((m) => live && setSpeech(m));
    const read = () => setVoices(synth.getVoices());
    read();
    synth.addEventListener('voiceschanged', read);
    const timer = setTimeout(() => setWaited(true), VOICES_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', read);
      stopSample.current?.();
    };
  }, [synth]);

  const offered = speech ? speech.onDeviceVoices(voices) : [];
  const voice = speech ? speech.chooseVoice(voices, chosen ?? undefined) : null;
  // Until the voices have had time to come, "none" isn't known yet.
  const none = !synth || (speech !== null && voice === null && (waited || voices.length > 0));

  const hear = () => {
    if (!speech || !synth || !voice) return;
    stopSample.current?.();
    const speaker = speech.browserSpeaker(
      synth,
      voice,
      (text) => new SpeechSynthesisUtterance(text) as never,
    );
    stopSample.current = speech.readAloud(speaker, words.t('voices.device.sample'), () => {
      stopSample.current = null;
    });
  };

  return (
    <section className="st-card vo-card" aria-labelledby="st-device-voice-title">
      <h2 id="st-device-voice-title" className="st-card-title">
        {words.t('voices.device.title')}
      </h2>
      <p className="st-note">{words.t('voices.device.help')}</p>
      {none ? (
        <p className="st-note">{words.t('prompter.noVoice')}</p>
      ) : (
        voice && (
          <div className="vo-device">
            <Select
              className="vo-preset vo-device-voice"
              aria-label={words.t('voices.device.label')}
              selectedKey={voice.voiceURI}
              onSelectionChange={(key) => {
                if (key !== null && key !== voice.voiceURI) choose(String(key));
              }}
            >
              <Label className="ss-visually-hidden">{words.t('voices.device.label')}</Label>
              <AriaButton className="pr-picker-button">
                <SelectValue />
                <Icon name="arrow_drop_down" />
              </AriaButton>
              <Popover className="ss-root sb-popover" style={themeStyle}>
                <ListBox
                  className="sb-menu"
                  items={offered.map((v) => ({ id: v.voiceURI, name: v.name }))}
                >
                  {(item) => (
                    <ListBoxItem id={item.id} className="sb-menu-item">
                      {item.name}
                    </ListBoxItem>
                  )}
                </ListBox>
              </Popover>
            </Select>
            <Button
              variant="quiet"
              icon="play_arrow"
              aria-label={words.t('voices.device.hear')}
              onPress={hear}
            >
              {words.t('voices.hear')}
            </Button>
          </div>
        )
      )}
    </section>
  );
}
