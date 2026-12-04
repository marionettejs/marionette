export default function config() {
  return {
    config: { locale: 'en' },
    plugins: [node => { node.props.fromProbeConfig = 'loaded'; }],
  };
}
