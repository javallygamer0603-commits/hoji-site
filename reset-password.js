const resetForm = document.getElementById('resetForm');
const resetFeedback = document.getElementById('resetFeedback');

function setFeedback(text, isError = false) {
  resetFeedback.textContent = text;
  resetFeedback.style.color = isError ? '#a12a20' : '#1c7a6d';
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Erro na requisicao');
  return data;
}

resetForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const token = new URLSearchParams(window.location.search).get('token') || '';
  const newPassword = document.getElementById('newPassword').value;
  const confirmPassword = document.getElementById('confirmPassword').value;

  if (!token) return setFeedback('Token de redefinicao ausente.', true);
  if (newPassword !== confirmPassword) return setFeedback('As senhas nao conferem.', true);

  try {
    await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword })
    });

    setFeedback('Senha atualizada com sucesso. Voce ja pode fazer login.');
    resetForm.reset();
  } catch (error) {
    setFeedback(error.message, true);
  }
});