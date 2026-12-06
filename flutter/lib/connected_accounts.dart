import 'package:flutter/material.dart';

import 'trillionai_identity.dart';

class ConnectedAccounts extends StatefulWidget {
  const ConnectedAccounts({super.key, required this.load});

  final Future<List<ConnectedAccountProvider>> Function() load;

  @override
  State<ConnectedAccounts> createState() => _ConnectedAccountsState();
}

class _ConnectedAccountsState extends State<ConnectedAccounts> {
  List<ConnectedAccountProvider>? accounts;
  bool unavailable = false;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> refresh() async {
    if (!mounted || _loading) return;
    setState(() { _loading = true; accounts = null; unavailable = false; });
    try {
      final result = await widget.load().timeout(const Duration(seconds: 8));
      if (mounted) setState(() { accounts = result; _loading = false; });
    } catch (_) {
      if (mounted) setState(() { unavailable = true; _loading = false; });
    }
  }

  String label(ConnectedAccountProvider provider) => switch (provider) {
    ConnectedAccountProvider.email => 'Email',
    ConnectedAccountProvider.phone => 'Phone',
    ConnectedAccountProvider.google => 'Google',
    ConnectedAccountProvider.apple => 'Apple',
    ConnectedAccountProvider.facebook => 'Facebook',
    ConnectedAccountProvider.other => 'Other provider',
  };

  @override
  Widget build(BuildContext context) {
    final current = accounts;
    final loading = _loading;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Connected accounts', style: Theme.of(context).textTheme.titleMedium),
      if (loading)
        const Text('Checking connected accounts.')
      else if (unavailable)
        const Text('Connected account information is unavailable.')
      else if (current != null && current.isEmpty)
        const Text('No connections reported by the authentication provider.')
      else if (current != null)
        for (final provider in current) Text(label(provider)),
      TextButton(
        onPressed: loading ? null : refresh,
        child: Text(unavailable ? 'Retry' : 'Refresh connected accounts'),
      ),
    ]);
  }
}
