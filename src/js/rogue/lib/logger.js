import BRAGI from 'bragi-browser';
import LogStore from './log-store';

BRAGI.transports.get('Console').property({
  showMeta: false
});

export default (group, message, isError = true) => {
  const stack = isError ? new Error(message).stack : null;

  LogStore.add({
    type: isError ? 'Error' : 'System',
    group,
    message,
    stack
  });

  if(isError) console.error(stack);

  BRAGI.log(group, message);
};

window.addEventListener('error', event => {
  LogStore.add({
    type: 'Error',
    group: 'Runtime',
    message: event.message || 'Unknown runtime error',
    stack: event.error && event.error.stack
  });
});

window.addEventListener('unhandledrejection', event => {
  const reason = event.reason;

  LogStore.add({
    type: 'Error',
    group: 'Promise',
    message: String(reason),
    stack: reason && reason.stack
  });
});
