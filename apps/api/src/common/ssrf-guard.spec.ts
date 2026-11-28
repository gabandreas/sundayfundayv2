import {
  assertSafeExternalUrl,
  assertSafeExternalUrlWithDns,
  constantTimeSecretEquals,
  neutralizeSpreadsheetCell,
  sanitizeSafeHrefUrl,
} from './ssrf-guard.util';

describe('Security Guard Utilities (SSRF, Safe Href, Constant-Time Compare, CSV/Excel Neutralizer)', () => {
  describe('assertSafeExternalUrl', () => {
    it('allows valid HTTPS public URLs without embedded credentials', () => {
      expect(assertSafeExternalUrl('https://hooks.slack.com/services/T00/B00/XXX')).toBe(
        'https://hooks.slack.com/services/T00/B00/XXX',
      );
      expect(assertSafeExternalUrl('https://opencode.ai/zen/v1')).toBe(
        'https://opencode.ai/zen/v1',
      );
    });

    it.each([
      'http://hooks.slack.com/services/insecure',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://user:pass@example.com/webhook',
      'https://localhost/api',
      'https://sub.localhost/api',
      'https://printer.local/api',
      'https://svc.internal/api',
      'https://metadata.google.internal/computeMetadata/v1/',
      'https://127.0.0.1/admin',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.1/internal',
      'https://172.16.0.1/internal',
      'https://192.168.1.1/router',
      'https://100.64.0.1/cgnat',
      'https://0.0.0.0/zero',
      'https://[::1]/loopback',
      'https://[fe80::1]/linklocal',
      'https://[fc00::1]/ula',
      'https://[::ffff:127.0.0.1]/v4mapped',
      'not-a-url',
    ])('rejects unsafe external URL: %s', (badUrl) => {
      expect(() => assertSafeExternalUrl(badUrl)).toThrow();
    });
  });

  describe('assertSafeExternalUrlWithDns', () => {
    it('blocks public-looking hostnames whose DNS resolves to private/loopback/link-local IPs', async () => {
      await expect(
        assertSafeExternalUrlWithDns('https://rebind.attacker.example/hook', {
          lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
        }),
      ).rejects.toThrow();

      await expect(
        assertSafeExternalUrlWithDns('https://rebind-meta.attacker.example/hook', {
          lookupFn: async () => [{ address: '169.254.169.254', family: 4 }],
        }),
      ).rejects.toThrow();
    });

    it('allows hostnames resolving strictly to public IPs', async () => {
      await expect(
        assertSafeExternalUrlWithDns('https://api.deepseek.com/v1/chat/completions', {
          lookupFn: async () => [{ address: '104.18.26.120', family: 4 }],
        }),
      ).resolves.toBe('https://api.deepseek.com/v1/chat/completions');
    });
  });

  describe('sanitizeSafeHrefUrl', () => {
    it('allows only https:// and http:// URLs and rejects script/data schemes', () => {
      expect(sanitizeSafeHrefUrl('https://billing.example.com/cancel')).toBe(
        'https://billing.example.com/cancel',
      );
      expect(sanitizeSafeHrefUrl('http://billing.example.com/cancel')).toBe(
        'http://billing.example.com/cancel',
      );
      expect(sanitizeSafeHrefUrl('javascript:alert(document.cookie)')).toBeNull();
      expect(sanitizeSafeHrefUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeSafeHrefUrl('vbscript:msgbox(1)')).toBeNull();
      expect(sanitizeSafeHrefUrl('')).toBeNull();
    });
  });

  describe('constantTimeSecretEquals', () => {
    it('returns true only for exact non-empty secret matches and false otherwise', () => {
      expect(constantTimeSecretEquals('my-cron-secret-123', 'my-cron-secret-123')).toBe(true);
      expect(constantTimeSecretEquals('my-cron-secret-123', 'my-cron-secret-124')).toBe(false);
      expect(constantTimeSecretEquals('short', 'much-longer-secret')).toBe(false);
      expect(constantTimeSecretEquals('', '')).toBe(false);
      expect(constantTimeSecretEquals(undefined, 'secret')).toBe(false);
    });
  });

  describe('neutralizeSpreadsheetCell', () => {
    it('prefixes formula-triggering leading characters while preserving benign text', () => {
      expect(neutralizeSpreadsheetCell('=CMD|" /C calc"!A0')).toBe("'=CMD|\" /C calc\"!A0");
      expect(neutralizeSpreadsheetCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
      expect(neutralizeSpreadsheetCell('-1+1')).toBe("'-1+1");
      expect(neutralizeSpreadsheetCell('@SUM(1,2)')).toBe("'@SUM(1,2)");
      expect(neutralizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1");
      expect(neutralizeSpreadsheetCell('\r=1+1')).toBe("'\r=1+1");
      expect(neutralizeSpreadsheetCell('Netflix Standard')).toBe('Netflix Standard');
      expect(neutralizeSpreadsheetCell('')).toBe('');
    });
  });
});
