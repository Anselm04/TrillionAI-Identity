import 'package:flutter/material.dart';

import 'account_operation_generation.dart';
import 'domain_join_page.dart';
import 'identity_api.dart';
import 'identity_operation_status.dart';

export 'domain_join_page.dart' show domainJoinReviewPath;

const _neutralReceipt =
    'If eligible, your request will be available for review.';

class DomainJoinIntake extends StatefulWidget {
  const DomainJoinIntake({super.key, required this.submit});
  final Future<Map<String, dynamic>> Function() submit;

  @override
  State<DomainJoinIntake> createState() => _DomainJoinIntakeState();
}

class _DomainJoinIntakeState extends State<DomainJoinIntake> {
  bool busy = false;
  String message = '';

  Future<void> request() async {
    if (busy) return;
    setState(() {
      busy = true;
      message = '';
    });
    const failure = 'Your request could not be confirmed. Try again later.';
    var result = failure;
    try {
      final response = await widget.submit();
      if (response.length == 1 && response['message'] == _neutralReceipt) {
        result = _neutralReceipt;
      }
    } catch (_) {
      /* Never display raw provider details. */
    }
    if (mounted)
      setState(() {
        busy = false;
        message = result;
      });
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Request to join an organisation'),
      const Text(
        'The team owner can review eligible requests. A request does not grant access.',
      ),
      OutlinedButton(
        onPressed: busy ? null : request,
        child: const Text('Request organisation review'),
      ),
      IdentityOperationStatus(message: message),
    ],
  );
}

class DomainJoinReview extends StatefulWidget {
  const DomainJoinReview({super.key, required this.load});
  final Future<Map<String, dynamic>> Function(String? after) load;

  @override
  State<DomainJoinReview> createState() => _DomainJoinReviewState();
}

class _DomainJoinReviewState extends State<DomainJoinReview> {
  final operations = AccountOperationGeneration();
  DomainJoinPage? page;
  bool busy = false;
  String message = '';

  Future<void> open(String? after) async {
    final ticket = operations.begin();
    if (ticket == null) return;
    setState(() {
      busy = true;
      page = null;
      message = 'Loading domain join requests.';
    });
    DomainJoinPage? result;
    var failure =
        'The review page could not be confirmed. Reload to try again.';
    try {
      result = validatedDomainJoinPage(await widget.load(after),after:after);
    } on IdentityRequestException catch (error) {
      if (error.status == 401) {
        failure = 'Verify your authenticator again before reviewing requests.';
      }
    } catch (_) {
      /* Never display raw provider details. */
    }
    if (!mounted || !operations.finish(ticket)) return;
    setState(() {
      busy = false;
      page = result;
      message =
          result == null
              ? failure
              : result.requests.isEmpty
              ? 'No pending requests on this page.'
              : 'Pending domain join requests loaded.';
    });
  }

  void clear() {
    operations.invalidate();
    setState(() {
      busy = false;
      page = null;
      message = '';
    });
  }

  @override
  void dispose() {
    operations.invalidate();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text('Domain join requests'),
      const Text(
        'Review is audited. Use the separate invitation form if you decide to invite someone.',
      ),
      OutlinedButton(
        onPressed: busy ? null : () => open(null),
        child: const Text('Load domain join requests'),
      ),
      TextButton(
        onPressed: clear,
        child: const Text('Clear domain join requests'),
      ),
      IdentityOperationStatus(message: message),
      for (final row in page?.requests ?? const <DomainJoinRequest>[])
        Text('${row.email} · ${row.requestedAt}'),
      if (page?.next != null)
        OutlinedButton(
          onPressed: busy ? null : () => open(page?.next),
          child: const Text('Next domain join page'),
        ),
    ],
  );
}
