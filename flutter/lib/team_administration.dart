import 'package:flutter/material.dart';
import 'team_administration_receipt.dart';

class TeamAdministration extends StatefulWidget {
  const TeamAdministration({super.key, required this.request,
    required this.requestMutation,required this.isCurrentSession,this.domainReview});
  final Future<Map<String,dynamic>> Function(String,String,Object?) request;
  final Future<Map<String,dynamic>> Function(String,String,int,Object?) requestMutation;
  final bool Function() isCurrentSession;
  final Widget Function(String organisationId)? domainReview;
  @override
  State<TeamAdministration> createState() => _TeamAdministrationState();
}
class _TeamAdministrationState extends State<TeamAdministration> {
  final name = TextEditingController();
  List<Map<String,dynamic>> organisations = [], members = [];
  String? selected, cursor;
  bool busy = false;
  String message = '';
  bool get current => mounted && widget.isCurrentSession();
  Map<String,dynamic>? get organisation {
    for (final row in organisations) { if (row['id'] == selected) return row; }
    return null;
  }
  Future<void> run(Future<void> Function() work) async {
    if (busy || !current) return;
    setState(() { busy = true; message = ''; });
    try { await work(); }
    catch (e) { if (current) setState(() => message = e.toString()); }
    finally { if (current) setState(() => busy = false); }
  }
  Future<void> loadOrganisations() async {
    List<Map<String,dynamic>>? next;
    try {
      next=readTeamOrganisations(await widget.request('GET','/v1/organisations',null));
    } catch (_) { next=null; }
    if (!current) return;
    if(next==null) {
      setState(() { organisations=[];selected=null;members=[];cursor=null; });
      throw StateError('The organisation list could not be verified.');
    }
    final verified=next;
    setState(() {
      organisations = verified;
      members=[];cursor=null;
      if (!verified.any((o) => o['id'] == selected)) selected=null;
    });
  }
  Future<void> loadMembers({bool append=false}) async {
    final id=selected;
    if (id==null) return;
    final after=append?cursor:null;
    final path='/v1/organisations/'+Uri.encodeComponent(id)+'/members'+
      (after==null?'':'?after='+Uri.encodeComponent(after));
    ({List<Map<String,dynamic>> members,String? cursor})? page;
    try {
      page=readTeamMembers(await widget.request('GET',path,null),after);
    } catch (_) { page=null; }
    if (!current || selected!=id) return;
    if(page==null) {
      setState(() { members=[];cursor=null; });
      throw StateError('The member list could not be verified. Refresh before retrying.');
    }
    final verified=page;
    setState(() { members=[if(append)...members,...verified.members]; cursor=verified.cursor; });
  }
  Future<void> change(Map<String,dynamic> member,String role,String status,{bool remove=false}) => run(() async {
    final id=selected;
    if(id==null)return;
    final confirmed=await showDialog<bool>(context:context,builder:(ctx)=>AlertDialog(
      title:Text(remove?'Remove member?':'Change membership?'),
      actions:[TextButton(onPressed:()=>Navigator.pop(ctx,false),child:const Text('Cancel')),
        TextButton(onPressed:()=>Navigator.pop(ctx,true),child:const Text('Confirm'))]));
    if(confirmed!=true || !current || selected!=id)return;
    setState(() { members=[];cursor=null; });
    await widget.requestMutation(remove?'DELETE':'PATCH','/v1/organisations/'+Uri.encodeComponent(id)+'/members/'+Uri.encodeComponent(member['user_id'] as String),204,remove?null:{'role':role,'status':status});
    if(!current)return;
    await loadOrganisations();
    if(!current)return;
    if(selected!=null && organisation?['role']!='customer') { await loadMembers(); }
    else { setState(() { members=[];cursor=null; }); }
  });
  @override
  Widget build(BuildContext context) {
    final actor=organisation?['role'];
    return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      const Text('Team administration'),
      TextField(controller:name,maxLength:200,decoration:const InputDecoration(labelText:'New organisation name')),
      FilledButton(onPressed:busy?null:()=>run(()async{
        final requested=name.text.trim();
        if(requested.isEmpty)throw StateError('Enter an organisation name');
        final receipt=await widget.requestMutation('POST','/v1/organisations',201,{'name':requested});
        if(!current)return;
        if(!confirmedTeamCreation(receipt,requested)) {
          setState(() { organisations=[];selected=null;members=[];cursor=null; });
          throw StateError('Organisation creation could not be confirmed. Refresh organisations before trying again.');
        }
        name.clear();await loadOrganisations();
      }),child:const Text('Create organisation')),
      OutlinedButton(onPressed:busy?null:()=>run(loadOrganisations),child:const Text('Refresh organisations')),
      DropdownButton<String>(isExpanded:true,value:selected, hint:const Text('Select organisation'),
        items:organisations.map((o)=>DropdownMenuItem<String>(value:o['id'] as String,child:Text('${o['name']} (${o['role']})'))).toList(),
        onChanged:busy?null:(id){setState((){selected=id;members=[];cursor=null;});if(id!=null&&organisation?['role']!='customer')run(loadMembers);}),
      if(selected!=null) SelectableText('Organisation ID: $selected'),
      if(selected!=null && actor!='customer')
        OutlinedButton(onPressed:busy?null:()=>run(loadMembers),child:const Text('Refresh members')),
      if (selected!=null && actor=='owner' && widget.domainReview!=null)
        widget.domainReview!(selected!),
      for(final member in members) ...[
        Text('${member['user_id']} — ${member['role']} — ${member['status']}'),
        if(actor=='owner'||(actor=='admin'&&['staff','customer'].contains(member['role']))) ...[
          if(member['status']!='invited') ...[
            DropdownButton<String>(value:member['role'] as String,items:(actor=='owner'?['owner','admin','staff','customer']:['staff','customer']).map((role)=>DropdownMenuItem(value:role,child:Text(role))).toList(),
              onChanged:busy?null:(role){if(role!=null)change(member,role,member['status'] as String);}),
            TextButton(onPressed:busy?null:()=>change(member,member['role'] as String,member['status']=='active'?'suspended':'active'),child:Text(member['status']=='active'?'Suspend':'Reactivate')),
          ],
          TextButton(onPressed:busy?null:()=>change(member,member['role'] as String,member['status'] as String,remove:true),child:const Text('Remove member')),
        ],
        const Divider(),
      ],
      if(cursor!=null)OutlinedButton(onPressed:busy?null:()=>run(()=>loadMembers(append:true)),child:const Text('Load more members')),
      if(message.isNotEmpty)Text(message),
    ]);
  }
  @override
  void dispose(){name.dispose();super.dispose();}
}
