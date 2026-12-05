import 'package:flutter/material.dart';

import 'identity_operation_status.dart';

class RecordedPasswordSignIns extends StatefulWidget {
  const RecordedPasswordSignIns({super.key, required this.load});

  final Future<Map<String, dynamic>> Function() load;

  @override
  State<RecordedPasswordSignIns> createState() => _RecordedPasswordSignInsState();
}

class _RecordedPasswordSignInsState extends State<RecordedPasswordSignIns> {
  List<DateTime>? dates;
  bool loading = false;
  bool unavailable = false;

  Future<void> refresh() async {
    if (loading) return;
    setState(() {
      dates = null;
      loading = true;
      unavailable = false;
    });
    try {
      final data = await widget.load();
      final rows = data['entries'];
      if (data['source'] != 'identity_api_password' || data['days'] != 30 ||
          rows is! List || rows.length > 25) {
        throw const FormatException('Invalid recorded sign-in list');
      }
      final result = <DateTime>[];
      for (final row in rows) {
        final stamp = row is Map ? row['signed_in_at'] : null;
        final date = stamp is String ? DateTime.tryParse(stamp) : null;
        if (date == null) throw const FormatException('Invalid sign-in timestamp');
        result.add(date.toLocal());
      }
      if (mounted) setState(() => dates = result);
    } catch (_) {
      if (mounted) setState(() => unavailable = true);
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final current = dates;
    final format = MaterialLocalizations.of(context);
    final status = loading ? 'Loading recorded sign-ins.'
        : unavailable ? 'Recorded sign-ins couldn’t be loaded. Try again.'
        : current == null ? ''
        : current.isEmpty ? 'No sign-ins were recorded from this source in the last 30 days.'
        : current.length == 1 ? '1 recorded sign-in loaded.'
        : '${current.length} recorded sign-ins loaded.';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Recorded password sign-ins',
          style: Theme.of(context).textTheme.titleMedium),
      const Text('Up to 25 password sign-ins from the last 30 days that were '
          'handled by the Identity API. Other sign-ins aren’t shown here.'),
      OutlinedButton(
        onPressed: loading ? null : refresh,
        child: Text(loading ? 'Loading…' : 'View recorded sign-ins'),
      ),
      IdentityOperationStatus(message: status),
      if (current != null)
        for (final stamp in current)
          Text('${format.formatMediumDate(stamp)} · '
              '${TimeOfDay.fromDateTime(stamp).format(context)}'),
    ]);
  }
}
