import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'identity_api.dart';
import 'identity_policy_receipts.dart';
import 'session_continuity.dart';

/// Optional host presentation, not an access or signup gate.
class IdentityPolicyReview extends StatelessWidget {
  const IdentityPolicyReview({
    super.key,
    this.enabled = false,
    required this.kind,
    required this.api,
    required this.expectedSession,
    required this.loadDocument,
  });

  final bool enabled;
  final IdentityPolicyKind kind;
  final IdentityApi api;
  final Session expectedSession;
  final LoadIdentityPolicy loadDocument;

  @override
  Widget build(BuildContext context) {
    final id = clientSessionId(expectedSession.accessToken);
    final current = api.client.auth.currentSession;
    if (!enabled || id == null || !sameIdentitySession(
      expectedSession.accessToken, expectedSession.user.id,
      current?.accessToken, current?.user.id,
    )) return const SizedBox.shrink();
    return _PolicyReview(
      key: ValueKey((expectedSession.user.id, id, kind)),
      kind: kind,
      client: IdentityPolicyReceipts(
        api: api, expectedSession: expectedSession, loadDocument: loadDocument,
      ),
    );
  }
}

class _PolicyReview extends StatefulWidget {
  const _PolicyReview({super.key, required this.kind, required this.client});
  final IdentityPolicyKind kind;
  final IdentityPolicyReceipts client;

  @override
  State<_PolicyReview> createState() => _PolicyReviewState();
}

class _PolicyReviewState extends State<_PolicyReview> {
  PreparedIdentityPolicy? prepared;
  DateTime? recordedAt;
  int generation = 0;
  bool busy = false;
  String notice = '';

  bool current(int ticket) => mounted && generation == ticket;
  bool get terms => widget.kind == IdentityPolicyKind.terms;

  Future<void> load() async {
    if (busy) return;
    final ticket = ++generation;
    setState(() {
      busy = true;
      prepared = null;
      recordedAt = null;
      notice = 'Checking the current document.';
    });
    try {
      final result = await widget.client.prepare(widget.kind);
      if (!current(ticket)) return;
      setState(() {
        prepared = result;
        recordedAt = result.document.recordedAt;
        notice = recordedAt == null
          ? 'Current document verified.'
          : 'Your response is already recorded for this version.';
      });
    } catch (_) {
      if (current(ticket)) setState(() => notice = 'The current document could not be verified.');
    } finally {
      if (current(ticket)) setState(() => busy = false);
    }
  }

  Future<void> record() async {
    final document = prepared;
    if (busy || document == null || recordedAt != null) return;
    final ticket = ++generation;
    setState(() { busy = true; notice = 'Recording your response.'; });
    try {
      final timestamp = await document.record();
      if (!current(ticket)) return;
      setState(() {
        recordedAt = timestamp;
        notice = terms ? 'Terms accepted for this version.' : 'Privacy notice acknowledged for this version.';
      });
    } catch (_) {
      if (!current(ticket)) return;
      setState(() {
        prepared = null;
        notice = 'Your response could not be confirmed. Review the current document before trying again.';
      });
    } finally {
      if (current(ticket)) setState(() => busy = false);
    }
  }

  void close() {
    ++generation;
    setState(() { prepared = null; recordedAt = null; busy = false; notice = ''; });
  }

  @override
  Widget build(BuildContext context) {
    final label = terms ? 'Terms' : 'Privacy notice';
    final document = prepared;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Semantics(header: true, child: Text(label)),
      OutlinedButton(onPressed: busy ? null : load, child: Text('Review current ${label.toLowerCase()}')),
      if (document != null || busy)
        TextButton(onPressed: busy && document != null ? null : close, child: const Text('Close review')),
      if (notice.isNotEmpty) Semantics(liveRegion: true, child: Text(notice)),
      if (document != null) ...[
        Text('Document version: ${document.document.version}'),
        SelectableText(document.content, semanticsLabel: '$label document: ${document.content}'),
        if (recordedAt == null)
          FilledButton(onPressed: busy ? null : record,
            child: Text(terms ? 'Accept terms' : 'Acknowledge privacy notice')),
      ],
    ]);
  }
}
