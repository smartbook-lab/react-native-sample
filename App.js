import React, { useEffect, useRef, useState } from 'react';
import { Button, Image, Linking, ScrollView, Text, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
const backend =
  process.env.EXPO_PUBLIC_BACKEND_URL || 'https://YOUR-SAMPLE-BACKEND.example';
const returnUri = 'smartbook-react-native-sample://auth/complete';
const storage = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const b64 = (bytes) => {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '',
    bits = 0,
    value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += alphabet[(value >>> bits) & 63];
    }
  }
  if (bits) out += alphabet[(value << (6 - bits)) & 63];
  return out;
};
export default function App() {
  const [me, setMe] = useState(null),
    [payment, setPayment] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const completing = useRef(false);
  async function api(path, body, token) {
    if (new URL(backend).protocol !== 'https:')
      throw Error('Use an HTTPS sample backend');
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(backend + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          await SecureStore.deleteItemAsync('session');
          setMe(null);
        }
        throw Error(data.error || 'Request failed');
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }
  async function complete(url) {
    if (completing.current) return;
    completing.current = true;
    try {
      const target = new URL(url);
      if (
        target.protocol !== 'smartbook-react-native-sample:' ||
        target.hostname !== 'auth' ||
        target.pathname !== '/complete'
      )
        throw Error('Unexpected login redirect');
      const saved = JSON.parse(
        (await SecureStore.getItemAsync('flow')) || 'null'
      );
      if (!saved || target.searchParams.get('handoff') !== saved.request_id)
        throw Error('Login handoff mismatch');
      const result = await api('/mobile/complete', saved);
      await SecureStore.setItemAsync('session', result.session_token, storage);
      await SecureStore.deleteItemAsync('flow');
      setMe(result.user);
    } finally {
      completing.current = false;
    }
  }
  useEffect(() => {
    (async () => {
      try {
        const token = await SecureStore.getItemAsync('session');
        if (token) setMe((await api('/api/me', undefined, token)).user);
        const url = await Linking.getInitialURL();
        if (url) await complete(url);
      } catch (e) {
        setError(e.message);
      }
    })();
  }, []);
  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function login() {
    const verifier = b64(await Crypto.getRandomBytesAsync(32)),
      digest = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        verifier,
        { encoding: Crypto.CryptoEncoding.BASE64 }
      ),
      code_challenge = digest
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const start = await api('/mobile/start', { code_challenge });
    const loginUrl = new URL(start.login_url);
    if (
      loginUrl.origin !== new URL(backend).origin ||
      loginUrl.pathname !== '/mobile/login'
    )
      throw Error('Unexpected login URL');
    await SecureStore.setItemAsync(
      'flow',
      JSON.stringify({ request_id: start.request_id, verifier }),
      storage
    );
    const result = await WebBrowser.openAuthSessionAsync(
      start.login_url,
      returnUri
    );
    if (result.type === 'success') await complete(result.url);
  }
  async function checkout() {
    const token = await SecureStore.getItemAsync('session');
    setPayment(await api('/api/checkout', {}, token));
  }
  async function refresh() {
    const token = await SecureStore.getItemAsync('session');
    setPayment(
      await api('/api/payments/' + payment.payment_id, undefined, token)
    );
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 28, paddingTop: 70, gap: 20 }}
    >
      <Text style={{ fontSize: 28, fontWeight: '700' }}>
        Smartbook + SmarteePay
      </Text>
      <Text>
        App secrets stay on the backend. Sign in through the system browser.
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: '#b00020' }}>
          {error}
        </Text>
      ) : null}
      {me ? (
        <View style={{ gap: 16 }}>
          <Text>Signed in as {me.name || me.sub}</Text>
          <Button
            disabled={busy}
            title="Pay LKR 10.00 with SmarteePay"
            onPress={() => run(checkout)}
          />
          <Button
            title="Sign out"
            onPress={() =>
              run(async () => {
                const token = await SecureStore.getItemAsync('session');
                await api('/api/logout', {}, token);
                await SecureStore.deleteItemAsync('session');
                setMe(null);
                setPayment(null);
              })
            }
          />
        </View>
      ) : (
        <Button
          disabled={busy}
          title="Login with Smartbook"
          onPress={() => run(login)}
        />
      )}
      {payment && (
        <>
          <Text>
            {payment.mode.toUpperCase()} · {payment.status}
          </Text>
          {payment.qr_data_url &&
            /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(
              payment.qr_data_url
            ) && (
              <Image
                source={{ uri: payment.qr_data_url }}
                style={{ width: 280, height: 280 }}
                accessibilityLabel="Scan checkout in Smartbook"
              />
            )}
          {payment.app_url?.startsWith('sbapp://service/auth-service/') && (
            <Button
              title="Approve in Smartbook"
              onPress={() => Linking.openURL(payment.app_url)}
            />
          )}
          <Button
            disabled={busy}
            title="Refresh payment status"
            onPress={() => run(refresh)}
          />
        </>
      )}
    </ScrollView>
  );
}
