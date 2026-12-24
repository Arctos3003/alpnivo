// Anmelden, Konto erstellen, Passwort zurücksetzen
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { endRecovery, explain, forgot, setPassword, signIn, signUp, useCloud } from '../cloud';
import { APP_URL } from '../config';
import { color } from '../theme';
import { Button, Dialog, Field, Note, Press, Segments, T, toast } from '../ui';

const MIN = 10; // Zeichen
type Mode = 'neu' | 'ein' | 'vergessen';

export function AuthForm({ start = 'neu', onDone }: { start?: Mode; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(start);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mail, setMail] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    if (mode === 'neu' && name.trim().length < 2) return setError('Gib einen Namen mit mindestens 2 Zeichen ein.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Gib eine gültige E-Mail-Adresse ein.');
    if (mode === 'neu' && password.length < MIN) return setError(`Nimm mindestens ${MIN} Zeichen für dein Passwort.`);
    setBusy(true);
    try {
      if (mode === 'ein') { await signIn(email, password); toast('Willkommen zurück!'); onDone?.(); }
      else if (mode === 'neu') {
        if (await signUp(email, password, name)) { toast(`Hallo ${name.trim()}!`); onDone?.(); }
        else setMail('Fast fertig: Öffne den Link in der E-Mail, die wir dir geschickt haben. Danach kannst du dich anmelden.');
      } else { await forgot(email); setMail('Falls es ein Konto mit dieser Adresse gibt, ist jetzt eine E-Mail mit einem Link unterwegs.'); }
    } catch (e) { setError(explain(e)); }
    setBusy(false);
  };
  if (mail) return <View style={s.form}><Note tone="info">{mail}</Note><Button label="Zur Anmeldung" onPress={() => { setMail(null); setMode('ein'); }} /></View>;
  return (
    <View style={s.form}>
      {mode !== 'vergessen' && <Segments value={mode} onChange={(m) => { setMode(m); setError(null); }} options={[{ key: 'neu', label: 'Konto erstellen' }, { key: 'ein', label: 'Anmelden' }]} />}
      {mode === 'vergessen' && <T>Gib deine E-Mail ein. Wir schicken dir einen Link für ein neues Passwort.</T>}
      {mode === 'neu' && <Field label="Dein Name" value={name} onChangeText={setName} maxLength={24} autoComplete="given-name" placeholder="So sehen dich deine Freunde" />}
      <Field label="E-Mail" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} inputMode="email" />
      {mode !== 'vergessen' && <Field label="Passwort" value={password} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete={mode === 'neu' ? 'new-password' : 'current-password'} onSubmitEditing={go} placeholder={mode === 'neu' ? `Mindestens ${MIN} Zeichen` : undefined} />}
      {error && <Note tone="bad">{error}</Note>}
      <Button label={mode === 'neu' ? 'Konto erstellen' : mode === 'ein' ? 'Anmelden' : 'Link schicken'} busy={busy} onPress={go} />
      {mode === 'ein' && <Button kind="ghost" label="Passwort vergessen?" onPress={() => { setMode('vergessen'); setError(null); }} />}
      {mode === 'vergessen' && <Button kind="ghost" label="Zurück" onPress={() => { setMode('ein'); setError(null); }} />}
      {mode === 'neu' && (
        <Press role="link" onPress={() => Linking.openURL(`${APP_URL}datenschutz.html`)} style={s.legal}>
          <T kind="small" style={{ textAlign: 'center' }}>Mit dem Konto gilt die <T kind="small" c={color.brand} style={{ textDecorationLine: 'underline' }}>Datenschutzerklärung</T>.</T>
        </Press>
      )}
    </View>
  );
}

/** Erscheint, wenn jemand den Link aus der Passwort-Mail geöffnet hat, oder über das Profil. */
export function PasswordDialog({ open, onClose }: { open?: boolean; onClose?: () => void }) {
  const { recovery } = useCloud();
  const [password, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { setPw(''); setError(null); endRecovery(); onClose?.(); };
  const save = async () => {
    if (password.length < MIN) return setError(`Nimm mindestens ${MIN} Zeichen.`);
    setBusy(true); setError(null);
    try { await setPassword(password); toast('Dein neues Passwort gilt ab jetzt.'); close(); } catch (e) { setError(explain(e)); }
    setBusy(false);
  };
  return (
    <Dialog open={open ?? recovery} onClose={close} title="Neues Passwort">
      <Field label="Neues Passwort" value={password} onChangeText={setPw} secureTextEntry autoComplete="new-password" placeholder={`Mindestens ${MIN} Zeichen`} onSubmitEditing={save} />
      {error && <Note tone="bad">{error}</Note>}
      <Button label="Passwort speichern" busy={busy} onPress={save} />
    </Dialog>
  );
}
const s = StyleSheet.create({ form: { gap: 14 }, legal: { minHeight: 32, justifyContent: 'center' } });
