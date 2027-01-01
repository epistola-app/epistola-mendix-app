// Signs in as one of the people of the demo.
document.querySelectorAll('.people button').forEach((button) => {
  button.addEventListener('click', () => {
    for (const [input, value] of [
      ['usernameInput', button.dataset.name],
      ['passwordInput', button.dataset.password],
    ]) {
      const field = document.getElementById(input);
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.getElementById('loginButton').click();
  });
});
