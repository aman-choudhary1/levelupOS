import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Card, IconButton, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRounded from '@mui/icons-material/VisibilityOffRounded';
import { motion } from 'framer-motion';
import { errorMessage } from '../api/base';
import { useAuthStatusQuery, useAutoLoginMutation, useLazyMeQuery, useLoginMutation } from '../api/endpoints';

export default function LoginPage() {
  const theme = useTheme();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [login, { isLoading, error }] = useLoginMutation();
  const status = useAuthStatusQuery();
  const [refreshMe] = useLazyMeQuery();
  const [autoLogin, auto] = useAutoLoginMutation();
  const goNext = () => {
    const next = params.get('next');
    navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard', { replace: true });
  };

  // Personal local mode: open straight into the workspace, no password.
  useEffect(() => {
    if (!status.data?.autoLogin || auto.isLoading || auto.isSuccess || auto.isError) return;
    void autoLogin()
      .unwrap()
      .then(() => refreshMe())
      .then(goNext)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.data?.autoLogin]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login({ email, password }).unwrap();
      await refreshMe();
      goNext();
    } catch {
      /* shown below */
    }
  };

  if (status.isLoading || (status.data?.autoLogin && !auto.isError))
    return (
      <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }} aria-busy="true">
        <Typography color="text.secondary">Opening your workspace…</Typography>
      </Box>
    );

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        p: 2,
        background: `radial-gradient(900px 500px at 15% -10%, ${alpha(theme.palette.primary.main, 0.18)}, transparent 60%), ${theme.palette.background.default}`,
      }}
    >
      <Card component={motion.div} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} sx={{ width: '100%', maxWidth: 420, p: { xs: 3, sm: 4 } }}>
        <Stack spacing={3} component="form" onSubmit={submit} noValidate>
          <Stack spacing={1} alignItems="flex-start">
            <Box component="img" src="/favicon.svg" alt="" sx={{ width: 44, height: 44, borderRadius: 2.5 }} />
            <Typography variant="h1">LevelUp OS</Typography>
            <Typography color="text.secondary">Become better every day. Sign in to your private workspace.</Typography>
          </Stack>
          {status.data && !status.data.ownerConfigured && (
            <Alert severity="info">
              No owner account exists yet. Create it from a terminal:
              <Box component="code" sx={{ display: 'block', mt: 1, fontSize: 12 }}>
                npm run owner:create -- --email you@example.com
              </Box>
            </Alert>
          )}
          {error && <Alert severity="error">{errorMessage(error)}</Alert>}
          <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus size="medium" />
          <TextField
            label="Password"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            size="medium"
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((s) => !s)} edge="end">
                      {show ? <VisibilityOffRounded /> : <VisibilityRounded />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button type="submit" variant="contained" size="large" disabled={isLoading || !email || !password}>
            {isLoading ? 'Signing in…' : 'Sign in'}
          </Button>
          <Typography variant="caption" color="text.secondary" textAlign="center">
            Private single-owner workspace · no public sign-up
          </Typography>
        </Stack>
      </Card>
    </Box>
  );
}
